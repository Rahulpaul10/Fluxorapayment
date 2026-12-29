import { keccak256, recoverAddress, type Hex } from 'viem'
import { isHex } from '@/lib/cctpMessage'

/**
 * Local check of a Circle attestation before it is submitted. The destination contract verifies the same thing on chain
 * (so a bad attestation can never mint), but checking first means a bad or tampered attestation is refused BEFORE the person
 * signs and pays gas for a transaction that would fail. An attestation is exactly `threshold` signatures of 65 bytes each,
 * over keccak256(message), from distinct enabled attesters, in strictly ascending signer order.
 */
export type AttestationCheck = { ok: true; signers: string[] } | { ok: false; problem: string }

const tail20 = (v: string) => `0x${v.replace(/^0x/i, '').slice(-40).toLowerCase()}`

export async function verifyAttestation(message: string, attestation: string, enabledAttesters: readonly string[], threshold: number): Promise<AttestationCheck> {
  if (!isHex(message) || message === '0x') return { ok: false, problem: 'The message is missing or not hex.' }
  if (!isHex(attestation) || attestation === '0x') return { ok: false, problem: 'The attestation is missing or not hex.' }
  if (!Number.isInteger(threshold) || threshold < 1) return { ok: false, problem: 'The attester threshold could not be read.' }
  const allowed = new Set(enabledAttesters.map(tail20))
  if (allowed.size === 0) return { ok: false, problem: 'The enabled attester list could not be read.' }
  const bytes = (attestation.length - 2) / 2
  if (bytes !== 65 * threshold) return { ok: false, problem: `The attestation must hold exactly ${threshold} signatures of 65 bytes, but it is ${bytes} bytes.` }
  const digest = keccak256(message as Hex)
  const signers: string[] = []
  let previous = -1n
  for (let i = 0; i < threshold; i++) {
    const sig: Hex = `0x${attestation.slice(2 + i * 130, 2 + (i + 1) * 130)}`
    let who: string
    try {
      who = (await recoverAddress({ hash: digest, signature: sig })).toLowerCase()
    } catch {
      return { ok: false, problem: `Signature ${i + 1} is not a valid signature.` }
    }
    const n = BigInt(who)
    if (n <= previous) return { ok: false, problem: 'The attestation signers are not distinct and in ascending order.' }
    if (!allowed.has(who)) return { ok: false, problem: `Signature ${i + 1} is not from an enabled Circle attester.` }
    previous = n
    signers.push(who)
  }
  return { ok: true, signers }
}
