/* Make a new Algorand account for Slingshot: the deployer or the keeper (docs/slingshot-go-live.md).
   Works offline, and the same account works on MainNet and TestNet.

     npm run slingshot:account

   Run it on your own computer, never in a shared or cloud session: the 25 words it prints ARE the account.
   Write them down or put them straight where they belong (the keeper's go into Netlify as a secret).
   Never paste them into chat, an issue, a commit or a document. */
import algosdk from 'algosdk'

const a = algosdk.generateAccount()
console.log(`address  ${a.addr}`)
console.log(`words    ${algosdk.secretKeyToMnemonic(a.sk)}`)
console.log('\nThe address is safe to share. The 25 words are not: whoever has them controls the account.')
