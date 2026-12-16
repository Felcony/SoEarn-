import { PublicKey, SystemProgram, Transaction } from "@solana/web3.js"
import { boot } from "@/lib/bounded"
import { signAndSend } from "@/lib/sol"

/** Rent for an account of `space` bytes (2 years of 3,480 lamports per byte, including the 128 byte header). */
export const rentFor = (space: number) => (space + 128) * 6960

/**
 * Mint one NFT as a Token-2022 token with on-chain metadata. The mint account is derived from the
 * owner and a seed, so the owner's wallet is the only signer. Returns the mint address and signature.
 * Supply is 1 and the mint authority is revoked, so it can never be increased.
 */
export async function mintNft(owner: string, meta: { name: string; symbol: string; uri: string }, fee?: { to: string; lamports: number }) {
  const [spl, tm] = await Promise.all([import("@solana/spl-token"), import("@solana/spl-token-metadata")])
  const ownerKey = new PublicKey(owner)
  const seed = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.slice(0, 32)
  const mint = await PublicKey.createWithSeed(ownerKey, seed, spl.TOKEN_2022_PROGRAM_ID)
  const mintLen = spl.getMintLen([spl.ExtensionType.MetadataPointer])
  const metadata = { mint, name: meta.name, symbol: meta.symbol, uri: meta.uri, additionalMetadata: [] as [string, string][], updateAuthority: ownerKey }
  const total = mintLen + 4 + tm.pack(metadata).length
  const ata = spl.getAssociatedTokenAddressSync(mint, ownerKey, false, spl.TOKEN_2022_PROGRAM_ID)
  const tx = new Transaction()
  tx.feePayer = ownerKey
  if (fee && fee.lamports > 0) tx.add(SystemProgram.transfer({ fromPubkey: ownerKey, toPubkey: new PublicKey(fee.to), lamports: fee.lamports }))
  tx.add(
    SystemProgram.createAccountWithSeed({ fromPubkey: ownerKey, newAccountPubkey: mint, basePubkey: ownerKey, seed, lamports: rentFor(total), space: mintLen, programId: spl.TOKEN_2022_PROGRAM_ID }),
    spl.createInitializeMetadataPointerInstruction(mint, ownerKey, mint, spl.TOKEN_2022_PROGRAM_ID),
    spl.createInitializeMintInstruction(mint, 0, ownerKey, null, spl.TOKEN_2022_PROGRAM_ID),
    tm.createInitializeInstruction({ programId: spl.TOKEN_2022_PROGRAM_ID, metadata: mint, updateAuthority: ownerKey, mint, mintAuthority: ownerKey, name: meta.name, symbol: meta.symbol, uri: meta.uri }),
    spl.createAssociatedTokenAccountInstruction(ownerKey, ata, ownerKey, mint, spl.TOKEN_2022_PROGRAM_ID),
    spl.createMintToInstruction(mint, ata, ownerKey, 1, [], spl.TOKEN_2022_PROGRAM_ID),
    spl.createSetAuthorityInstruction(mint, ownerKey, spl.AuthorityType.MintTokens, null, [], spl.TOKEN_2022_PROGRAM_ID),
  )
  const sig = await signAndSend(tx)
  return { mint: mint.toBase58(), sig, cost: (rentFor(total) + rentFor(165 + 12) + 10000) / 1e9 }
}

/** Public JSON for wallets and explorers. Falls back to an inline data URI if storage refuses JSON. */
export async function metadataUri(uid: string, m: { name: string; description: string; image: string }): Promise<string> {
  const body = JSON.stringify({ name: m.name, symbol: "SOEARN", description: m.description, image: m.image, properties: { files: [{ uri: m.image, type: "image/jpeg" }], category: "image" } })
  try {
    const sdk = await boot()
    const r: any = await sdk.setFile(`postImages/${uid}/files`, new File([body], "metadata.json", { type: "application/json" }))
    if (r?.status === "uploaded" && r.url) return r.url
  } catch { /* fall through */ }
  return `data:application/json;base64,${btoa(unescape(encodeURIComponent(body)))}`
}
