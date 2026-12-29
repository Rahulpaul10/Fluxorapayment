import { useCallback, useEffect, useRef, useState } from 'react'
import { parseAbi, type Hex } from 'viem'
import { useAccount, usePublicClient } from 'wagmi'
import { useGuardedWrite } from '@/hooks/useGuardedWallet'
import { ARC_CHAIN_ID } from '@/config/networks'
import { ARC_DOMAIN, MIN_ARC_USDC_FOR_GAS, MIN_SUI_FOR_GAS, SUI_CCTP, SUI_DOMAIN, SUI_USDC_BURN_TOKEN, SUI_TYPE } from '@/config/sui'
import { ARC_TOKEN_MESSENGER, MESSAGE_TRANSMITTER_V2 } from '@/lib/cctpHistory'
import { checkBurnMessage, decodeBurnMessage, toBytes32 } from '@/lib/cctpMessage'
import { fetchAttestation, fetchStandardFee } from '@/lib/irisV2'
import { checkRecipientFor } from '@/lib/bridgeAddress'
import { readSuiAttesters, suiNonceUsed } from '@/lib/suiNonce'
import { verifyAttestation } from '@/lib/attestation'
import { buildSuiBurnTx, buildSuiMintTx, MAX_FEE, STANDARD_FINALITY } from '@/lib/suiCctp'
import { withRetry } from '@/lib/retry'
import { getSuiTransfer, listSuiTransfers, saveSuiTransfer, updateSuiTransfer, useSuiTransfers, type SuiTransfer } from '@/lib/suiTransfers'
import { getFees } from '@/lib/fees'
import { ensureAllowance } from '@/lib/tx'
import { waitForReceipt } from '@/lib/txTracker'
import { parseTxError } from '@/lib/errors'
import { USDC } from '@/lib/tokens'
import { useSuiWallet } from '@/components/bridge/suiWallet'

const tokenMessengerAbi = parseAbi(['function depositForBurn(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold)'])
const transmitterAbi = parseAbi([
  'function receiveMessage(bytes message, bytes attestation) returns (bool success)',
  'function usedNonces(bytes32 nonce) view returns (uint256)',
])
const ZERO32: Hex = `0x${'00'.repeat(32)}`

export interface BridgeInput {
  direction: SuiTransfer['direction']
  amount: bigint
  recipient: string
}

/** Turns a Sui wallet or network error into a plain sentence. */
export function describeSuiError(raw: string | undefined): string {
  const m = raw ?? 'The transaction failed on Sui.'
  if (/failed to fetch|networkerror|load failed|timed? ?out|\b429\b|rate.?limit|too many requests|unavailable|fetch failed|econnreset|could not reach/i.test(m)) return 'The network service did not answer (it may be busy or rate limited). Nothing was lost. Try again in a moment.'
  if (/insufficient.*gas|gas.*insufficient|no valid gas|not enough.*sui/i.test(m)) return 'Not enough SUI to pay for gas. Add SUI to your Sui wallet and try again.'
  if (/insufficient|balance/i.test(m)) return 'The Sui wallet does not hold enough USDC for this amount.'
  return m.length > 220 ? `${m.slice(0, 217)}...` : m
}

/**
 * The Arc <-> Sui transfer engine. One action runs at a time. Every state change is written to the local transfer record,
 * so a transfer can be resumed after a reload. A transfer becomes "completed" only after the destination transaction is
 * confirmed (Arc receipt or Sui transaction status) or the destination chain shows the message nonce as used. Nothing
 * here simulates a balance, a hash or a confirmation.
 */
class BurnFailed extends Error {}

export function useSuiBridge() {
  const sui = useSuiWallet()
  const { address: arcAddress, chainId } = useAccount()
  const arcClient = usePublicClient({ chainId: ARC_CHAIN_ID })
  const { writeContractAsync } = useGuardedWrite()
  const transfers = useSuiTransfers()
  const [activeId, setActiveId] = useState<string>()
  const [phase, setPhase] = useState<'idle' | 'approving' | 'burning' | 'attesting' | 'minting'>('idle')
  const [error, setError] = useState<string>()
  const [note, setNote] = useState<string>()
  const flying = useRef(false)
  const abort = useRef<AbortController>()

  useEffect(() => () => abort.current?.abort(), [])

  const active = transfers.find((t) => t.id === activeId)

  /** Run one action at a time. A second call while one runs is ignored, so nothing is ever submitted twice. */
  const exclusive = useCallback(async (fn: () => Promise<void>) => {
    if (flying.current) return
    flying.current = true
    setError(undefined)
    try {
      await fn()
    } finally {
      flying.current = false
      setPhase('idle')
    }
  }, [])

  const arcUsdcBalance = useCallback(async (): Promise<bigint> => {
    if (!arcClient || !arcAddress) throw new Error('Connect an Arc wallet first')
    return withRetry(() =>
      arcClient.readContract({
        address: USDC.address,
        abi: parseAbi(['function balanceOf(address) view returns (uint256)']),
        functionName: 'balanceOf',
        args: [arcAddress],
      }),
    )
  }, [arcClient, arcAddress])

  /** Everything that must be true before a burn. Returns the reason the transfer must not start, or undefined. */
  const preflight = useCallback(
    async (input: BridgeInput): Promise<string | undefined> => {
      if (input.amount <= 0n) return 'Enter an amount greater than zero.'
      // Checked here as well as on screen, so no caller can send to an address that was never validated.
      const rc = checkRecipientFor(input.direction, input.recipient)
      if (!rc.ok) return `${rc.error} Nothing was sent.`
      if (rc.address !== input.recipient) return 'The recipient address is not in its standard form. Nothing was sent.'
      const src = input.direction === 'arc-to-sui' ? ARC_DOMAIN : SUI_DOMAIN
      const dst = input.direction === 'arc-to-sui' ? SUI_DOMAIN : ARC_DOMAIN
      const fee = await fetchStandardFee(src, dst)
      if (!fee.ok) return `The fee could not be verified: ${fee.message} Nothing was sent.`
      if (fee.standardFeeBps !== 0) return "Circle now lists a fee for Standard Transfers on this route. This app only supports the free Standard Transfer, so it is paused. Nothing was sent."
      try {
        if (!arcAddress) return 'Connect your Arc wallet.'
        if (chainId !== ARC_CHAIN_ID) return 'Switch your Arc wallet to the Arc network.'
        if (!sui.address) return 'Connect your Sui wallet.'
        const suiGas = await sui.getBalance(SUI_TYPE)
        if (suiGas < MIN_SUI_FOR_GAS) return 'Your Sui wallet needs some SUI for gas (at least 0.03 SUI). Without it the transfer could not be completed on Sui.'
        const arc = await arcUsdcBalance()
        if (input.direction === 'arc-to-sui') {
          if (arc < input.amount + MIN_ARC_USDC_FOR_GAS) return 'Not enough USDC on Arc for this amount plus network fees.'
        } else {
          const suiUsdc = await sui.getBalance(SUI_CCTP.usdcType)
          if (suiUsdc < input.amount) return 'Not enough USDC on Sui for this amount.'
          if (arc < MIN_ARC_USDC_FOR_GAS) return 'Your Arc wallet needs some USDC for gas to receive the transfer on Arc.'
        }
      } catch (e) {
        return `A balance could not be read, so nothing was sent. ${describeSuiError(e instanceof Error ? e.message : String(e))}`
      }
      return undefined
    },
    [arcAddress, chainId, sui, arcUsdcBalance],
  )

  /** Has the destination chain already received this message? */
  const alreadyReceived = useCallback(
    async (t: SuiTransfer): Promise<boolean> => {
      if (!t.nonce) return false
      if (t.direction === 'arc-to-sui') return suiNonceUsed(t.nonce)
      if (!arcClient) throw new Error('Arc is not reachable')
      const used = (await arcClient.readContract({ address: MESSAGE_TRANSMITTER_V2, abi: transmitterAbi, functionName: 'usedNonces', args: [t.nonce as Hex] }))
      return used > 0n
    },
    [arcClient],
  )

  /**
   * Is the burn final? 'failed' only when the chain says the transaction reverted. A network or RPC problem is 'unknown': the
   * transfer then stays open (USDC may already be burned) and can be checked again, instead of being written off as failed.
   */
  const confirmBurn = useCallback(
    async (t: SuiTransfer): Promise<{ state: 'confirmed' | 'failed' | 'unknown'; message?: string }> => {
      if (t.direction === 'arc-to-sui') {
        if (!arcClient) return { state: 'unknown', message: 'Arc is not reachable right now.' }
        try {
          await waitForReceipt(arcClient, t.id as Hex)
          return { state: 'confirmed' }
        } catch (e) {
          const msg = parseTxError(e).message
          return /reverted onchain/i.test(e instanceof Error ? e.message : '') ? { state: 'failed', message: msg } : { state: 'unknown', message: msg }
        }
      }
      const done = await sui.waitForTx(t.id)
      if (done.ok) return { state: 'confirmed' }
      return { state: done.failed ? 'failed' : 'unknown', message: describeSuiError(done.error) }
    },
    [arcClient, sui],
  )

  /**
   * Circle returned a message and attestation for a confirmed burn. Check the message against what the person confirmed
   * and only then mark the transfer ready to mint; a mismatch is never minted.
   */
  const acceptAttestation = useCallback((id: string, t: SuiTransfer, r: { message: string; attestation: string; eventNonce?: string }) => {
    const srcDomain = t.direction === 'arc-to-sui' ? ARC_DOMAIN : SUI_DOMAIN
    const expected = {
      sourceDomain: srcDomain,
      destinationDomain: t.direction === 'arc-to-sui' ? SUI_DOMAIN : ARC_DOMAIN,
      mintRecipient: toBytes32(t.recipient),
      amount: BigInt(t.amount),
      burnToken: t.direction === 'arc-to-sui' ? toBytes32(USDC.address) : SUI_USDC_BURN_TOKEN,
      messageSender: toBytes32(t.sender),
      // The Arc TokenMessenger is known from Circle's docs: it must be the sender of an Arc-sourced message and the addressee of an Arc-bound one.
      ...(t.direction === 'arc-to-sui' ? { sender: toBytes32(ARC_TOKEN_MESSENGER) } : { recipient: toBytes32(ARC_TOKEN_MESSENGER) }),
    }
    try {
      const decoded = decodeBurnMessage(r.message)
      const problems = checkBurnMessage(decoded, expected)
      if (r.eventNonce && r.eventNonce.toLowerCase() !== decoded.nonce.toLowerCase()) problems.push("Circle's event nonce differs from the nonce inside the message")
      if (problems.length) {
        const msg = `Circle's message does not match your transfer (${problems.join('; ')}). It was not minted.`
        updateSuiTransfer(id, { status: 'failed', failedAt: 'attestation', error: msg })
        setError(msg)
        return
      }
      updateSuiTransfer(id, { status: 'ready-to-mint', message: r.message, attestation: r.attestation, nonce: decoded.nonce, error: undefined })
      setNote(undefined)
    } catch (e) {
      updateSuiTransfer(id, { status: 'failed', failedAt: 'attestation', error: `The attestation could not be read: ${e instanceof Error ? e.message : 'invalid message'}` })
    }
  }, [])

  /** Poll Circle for the attestation, check the message against the confirmed burn, then mark the transfer ready to mint. */
  const attest = useCallback(async (id: string) => {
    abort.current?.abort()
    const ctl = new AbortController()
    abort.current = ctl
    setPhase('attesting')
    let wait = 2000
    for (;;) {
      const t = getSuiTransfer(id)
      if (!t || ctl.signal.aborted) return
      if (t.status !== 'attesting') return
      const srcDomain = t.direction === 'arc-to-sui' ? ARC_DOMAIN : SUI_DOMAIN
      let r
      try {
        r = await fetchAttestation(srcDomain, t.id, fetch, ctl.signal)
      } catch {
        return
      }
      if (r.state === 'ready') {
        acceptAttestation(id, t, r)
        return
      }
      if (r.state === 'error') {
        if (!r.retryable) {
          setError(r.message)
          return
        }
        setNote(r.message)
        wait = r.status === 429 ? Math.min(wait * 2, 20_000) : Math.min(wait + 1000, 10_000)
      } else {
        setNote(undefined)
        wait = 2000
      }
      await new Promise((res) => setTimeout(res, wait))
    }
  }, [acceptAttestation])

  /** Start a transfer. The caller has already shown the review and received the person's explicit confirmation. */
  const start = useCallback(
    (input: BridgeInput) =>
      exclusive(async () => {
        const block = await preflight(input)
        if (block) {
          setError(block)
          return
        }
        setNote(undefined)
        let id: string | undefined
        try {
          if (input.direction === 'arc-to-sui') {
            if (!arcClient || !arcAddress) return
            setPhase('approving')
            const fees = await getFees(arcClient, ARC_CHAIN_ID)
            await ensureAllowance({ client: arcClient, write: (req) => writeContractAsync(req), token: USDC.address, symbol: 'USDC', owner: arcAddress, spender: ARC_TOKEN_MESSENGER, amount: input.amount, fees })
            setPhase('burning')
            const hash = await writeContractAsync({
              chainId: ARC_CHAIN_ID,
              address: ARC_TOKEN_MESSENGER,
              abi: tokenMessengerAbi,
              functionName: 'depositForBurn',
              args: [input.amount, SUI_DOMAIN, toBytes32(input.recipient) as Hex, USDC.address, ZERO32, MAX_FEE, STANDARD_FINALITY],
              maxFeePerGas: fees.maxFeePerGas,
              maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
            })
            id = hash
            saveSuiTransfer({ id, direction: input.direction, amount: input.amount.toString(), sender: arcAddress, recipient: input.recipient, status: 'burning' })
            setActiveId(id)
          } else {
            if (!sui.address) return
            setPhase('burning')
            const res = await sui.signAndExecute(buildSuiBurnTx({ sender: sui.address, amount: input.amount, arcRecipient: input.recipient }))
            if (!res.ok && !res.digest) {
              if (res.rejected) setError('You declined the transaction in your Sui wallet. Nothing was sent.')
              else setError(describeSuiError(res.error))
              return
            }
            id = res.digest as string
            saveSuiTransfer({ id, direction: input.direction, amount: input.amount.toString(), sender: sui.address, recipient: input.recipient, status: 'burning' })
            setActiveId(id)
            if (!res.ok) throw new BurnFailed(describeSuiError(res.error))
          }
          const burn = await confirmBurn(getSuiTransfer(id) as SuiTransfer)
          if (burn.state === 'failed') throw new BurnFailed(burn.message ?? 'The burn failed.')
          if (burn.state === 'unknown') {
            setError(`The burn was sent but could not be confirmed yet (${burn.message ?? 'no answer'}). It may still succeed, so nothing was marked failed. Open "Continue" under Unfinished transfers to check again, and do not start another transfer until you have.`)
            return
          }
          updateSuiTransfer(id, { status: 'attesting' })
        } catch (e) {
          const p = parseTxError(e)
          if (!id) {
            setError(p.rejected ? 'You declined the transaction in your wallet. Nothing was burned.' : p.message)
            return
          }
          if (e instanceof BurnFailed || /reverted onchain/i.test(p.message)) {
            updateSuiTransfer(id, { status: 'failed', failedAt: 'burn', error: p.message })
            setError(`The burn did not complete: ${p.message}`)
          } else {
            setError(`The burn was sent but could not be confirmed yet (${p.message}). Nothing was marked failed: use "Continue" under Unfinished transfers to check again.`)
          }
          return
        }
        await attest(id)
      }),
    [exclusive, preflight, confirmBurn, arcClient, arcAddress, writeContractAsync, sui, attest],
  )

  /** Submit the mint on the destination chain. Safe to retry: it is skipped if the message was already received. */
  const mint = useCallback(
    (id: string) =>
      exclusive(async () => {
        const t = getSuiTransfer(id)
        if (!t || (t.status !== 'ready-to-mint' && t.status !== 'minting') || !t.message || !t.attestation) return
        setActiveId(id)
        try {
          if (await alreadyReceived(t)) {
            updateSuiTransfer(id, { status: 'completed', error: undefined })
            return
          }
        } catch (e) {
          setError(`Could not check whether this transfer was already received: ${e instanceof Error ? e.message : 'unknown error'}. Nothing was submitted.`)
          return
        }
        // A receive transaction from an earlier attempt: if it succeeded we are done; if it may still be pending, do not stack a second one.
        if (t.direction === 'sui-to-arc' && t.mintRef && arcClient) {
          try {
            const prev = await arcClient.getTransactionReceipt({ hash: t.mintRef as Hex })
            if (prev.status === 'success') {
              updateSuiTransfer(id, { status: 'completed', error: undefined })
              return
            }
          } catch {
            if (Date.now() - t.updatedAt < 180_000) {
              setError('A receive transaction was already submitted and has not confirmed yet. Wait a few minutes for it, then try again if it never confirms. Nothing new was submitted.')
              return
            }
          }
        }
        setPhase('minting')
        updateSuiTransfer(id, { status: 'minting', error: undefined })
        try {
          if (t.direction === 'arc-to-sui') {
            if (!sui.address) throw new Error('Connect your Sui wallet to receive on Sui.')
            const suiGas = await sui.getBalance(SUI_TYPE)
            if (suiGas < MIN_SUI_FOR_GAS) throw new Error('Your Sui wallet needs some SUI for gas (at least 0.03 SUI).')
            // Sui cannot simulate this transaction for us, so the attestation is verified here first: a bad one never reaches the wallet.
            const set = await readSuiAttesters()
            const ok = await verifyAttestation(t.message, t.attestation, set.attesters, set.threshold)
            if (!ok.ok) {
              updateSuiTransfer(id, { status: 'ready-to-mint', error: `Circle's attestation did not verify (${ok.problem}). Nothing was submitted.` })
              setError(`Circle's attestation did not verify (${ok.problem}). Nothing was submitted and your burned USDC is not lost: try again in a moment.`)
              return
            }
            const res = await sui.signAndExecute(buildSuiMintTx({ sender: sui.address, message: t.message, attestation: t.attestation }))
            if (!res.ok) {
              if (res.rejected) {
                updateSuiTransfer(id, { status: 'ready-to-mint' })
                setError('You declined the transaction in your Sui wallet. The transfer is still ready to receive.')
                return
              }
              throw new Error(describeSuiError(res.error))
            }
            updateSuiTransfer(id, { mintRef: res.digest })
            const done = await sui.waitForTx(res.digest as string)
            if (!done.ok) throw new Error(done.failed ? describeSuiError(done.error) : `The receive was sent but could not be confirmed yet (${describeSuiError(done.error)}). Check again in a moment: it is skipped if it already went through`)
            updateSuiTransfer(id, { status: 'completed', mintRef: res.digest })
          } else {
            if (!arcClient || !arcAddress) throw new Error('Connect your Arc wallet to receive on Arc.')
            if (chainId !== ARC_CHAIN_ID) throw new Error('Switch your Arc wallet to the Arc network.')
            const fees = await getFees(arcClient, ARC_CHAIN_ID)
            const hash = await writeContractAsync({
              chainId: ARC_CHAIN_ID,
              address: MESSAGE_TRANSMITTER_V2,
              abi: transmitterAbi,
              functionName: 'receiveMessage',
              args: [t.message as Hex, t.attestation as Hex],
              maxFeePerGas: fees.maxFeePerGas,
              maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
            })
            updateSuiTransfer(id, { mintRef: hash })
            await waitForReceipt(arcClient, hash)
            updateSuiTransfer(id, { status: 'completed' })
          }
        } catch (e) {
          const p = parseTxError(e)
          if (p.rejected) {
            updateSuiTransfer(id, { status: 'ready-to-mint' })
            setError('You declined the transaction in your wallet. The transfer is still ready to receive.')
          } else {
            updateSuiTransfer(id, { status: 'ready-to-mint', error: p.message })
            setError(`Receiving failed: ${p.message}. You can try again. Your burned USDC is not lost: the attestation stays valid.`)
          }
        }
      }),
    [exclusive, alreadyReceived, sui, arcClient, arcAddress, chainId, writeContractAsync],
  )

  /** Pick up a stored transfer after a reload: re-check the burn, then continue from where it stopped. */
  const resume = useCallback(
    (id: string) =>
      exclusive(async () => {
        const t = getSuiTransfer(id)
        if (!t) return
        setActiveId(id)
        try {
          if (t.status === 'burning') {
            const burn = await confirmBurn(t)
            if (burn.state === 'failed') {
              updateSuiTransfer(id, { status: 'failed', failedAt: 'burn', error: burn.message })
              return
            }
            if (burn.state === 'unknown') {
              const msg = `The burn could not be confirmed yet (${burn.message ?? 'no answer'}). Nothing was marked failed: try Continue again in a moment.`
              updateSuiTransfer(id, { error: msg })
              setError(msg)
              return
            }
            updateSuiTransfer(id, { status: 'attesting', error: undefined })
          }
          if (t.status === 'minting' && (await alreadyReceived(t))) {
            updateSuiTransfer(id, { status: 'completed', error: undefined })
            return
          }
          if (t.status === 'minting') updateSuiTransfer(id, { status: 'ready-to-mint' })
        } catch (e) {
          setError(`Could not resume this transfer: ${parseTxError(e).message}. Nothing was changed.`)
          return
        }
        if (getSuiTransfer(id)?.status === 'attesting') await attest(id)
      }),
    [exclusive, confirmBurn, alreadyReceived, attest],
  )


  /**
   * Read-only status check for one unfinished transfer. It never asks a wallet for anything and never submits a transaction:
   * it only looks at the chains and at Circle, and moves the stored record forward when the facts say so. It does nothing
   * while another action is running. Any problem is stored on the record so it shows in the list.
   */
  const checking = useRef(new Set<string>())
  const refreshOne = useCallback(
    async (id: string) => {
      const first = getSuiTransfer(id)
      if (!first || flying.current || checking.current.has(id)) return
      if (first.status === 'completed' || first.status === 'failed') return
      checking.current.add(id)
      try {
        if (first.status === 'burning') {
          let state: 'confirmed' | 'failed' | 'unknown' = 'unknown'
          let message: string | undefined
          if (first.direction === 'arc-to-sui') {
            if (!arcClient) return
            try {
              const r = await arcClient.getTransactionReceipt({ hash: first.id as Hex })
              state = r.status === 'success' ? 'confirmed' : 'failed'
              if (state === 'failed') message = 'The burn transaction reverted on Arc.'
            } catch {
              message = 'The burn is not confirmed on Arc yet.'
            }
          } else {
            const r = await sui.waitForTx(first.id, 8_000)
            state = r.ok ? 'confirmed' : r.failed ? 'failed' : 'unknown'
            if (state !== 'confirmed') message = describeSuiError(r.error)
          }
          if (state === 'failed') {
            updateSuiTransfer(id, { status: 'failed', failedAt: 'burn', error: message })
            return
          }
          if (state === 'unknown') {
            updateSuiTransfer(id, { error: `${message ?? 'The burn is not confirmed yet.'} Checked again later.` })
            return
          }
          updateSuiTransfer(id, { status: 'attesting', error: undefined })
        }
        const t = getSuiTransfer(id)
        if (!t) return
        if (t.status === 'attesting') {
          const r = await fetchAttestation(t.direction === 'arc-to-sui' ? ARC_DOMAIN : SUI_DOMAIN, t.id)
          if (r.state === 'ready') acceptAttestation(id, t, r)
          else if (r.state === 'error') updateSuiTransfer(id, { error: r.message })
          else if (t.error) updateSuiTransfer(id, { error: undefined })
          return
        }
        if (t.status === 'ready-to-mint' || t.status === 'minting') {
          if (await alreadyReceived(t)) {
            updateSuiTransfer(id, { status: 'completed', error: undefined })
            return
          }
          // A receive that was started but never finished (the page was closed): make it available again after a few minutes.
          if (t.status === 'minting' && Date.now() - t.updatedAt > 180_000) updateSuiTransfer(id, { status: 'ready-to-mint', error: 'The earlier receive attempt did not complete. You can try again.' })
        }
      } catch (e) {
        updateSuiTransfer(id, { error: describeSuiError(e instanceof Error ? e.message : String(e)) })
      } finally {
        checking.current.delete(id)
      }
    },
    [arcClient, sui, acceptAttestation, alreadyReceived, flying],
  )

  const refreshAll = useCallback(async () => {
    for (const t of listSuiTransfers()) await refreshOne(t.id)
  }, [refreshOne])

  const reset = useCallback(() => {
    abort.current?.abort()
    setActiveId(undefined)
    setError(undefined)
    setNote(undefined)
  }, [])

  return { transfers, active, phase, error, note, start, mint, resume, refreshOne, refreshAll, preflight, reset, arcUsdcBalance }
}
