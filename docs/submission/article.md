# One bill, four private limits

Draft X thread for review. Each numbered paragraph is one post. Hold publication until approved.

1/ Four siblings owe a care provider $1,200. Two can't pay $300 each. How can they cover the bill without asking everyone to post their budget in the family chat? Try CoverTogether without a wallet. https://covertogether.vercel.app/playground

2/ Try these invented limits. Alice can pay $100, Ben $200, Claire $600 and Daniel $900. The first two stop at their caps. Claire and Daniel split the remaining $900 equally. The provider gets $1,200 and $600 goes back.

3/ Change Daniel's limit to $299. Now the family is one dollar short. Nobody is charged. In a separate BNB Smart Chain testnet run we checked that all 1,199 mock tokens came back. https://covertogether.vercel.app/replay/short

4/ Why Zama FHE? The escrow needs to compare limits and compute shares without handing the organizer a list of everyone's finances. It computes on encrypted values. The public result says whether the bill was covered. https://covertogether.vercel.app/replay/paid

5/ We asked four wallets to open the same receipt field. Its owner succeeded. The organizer, provider and an unrelated wallet each received a permission denial. This is a recorded test. https://covertogether.vercel.app/evidence/access

6/ Addresses, invoice terms, timing and gas are public. People who combine their receipts can infer other shares. The token wrapper can change its observer policy. We use test assets only. https://covertogether.vercel.app/privacy

7/ Follow the transaction links, compare the paid and failed escrows, then run the tests from a clean checkout. The README explains what a public replay proves and what required the original wallets. https://github.com/zaikaman/CoverTogether #BNBChain #Zama
