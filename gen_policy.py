import json
FN="@origin.kind == 'function' && @origin.module == 'earn'"
U="@user.id != null"
ADMIN="@user.id == @const.ADMIN"
def col(desc, fields, read, create=None, update=None, delete="false", extra=None):
    d={"description":desc,"tier":"durable","fields":fields,"rules":{
        "read":read,
        "create":create if create is not None else f"{U} && {FN}",
        "update":update if update is not None else f"{U} && {FN}",
        "delete":delete}}
    if extra: d.update(extra)
    return d
FNONLY=f"{U} && {FN}"
OWN="@user.id != null && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)"
VER_UP=f"{FNONLY} && @newData.version == @data.version + 1"
VER_NEW=f"{FNONLY} && @newData.version == 1"
P={"oapp":True,
"boundaries":{"egress":[{"id":"oapp-egress","allow":["service:cap","service:x402","service:HELIUS_RPC_CALL"],"mode":"locked"}]},
"auth":{"wallets":True,"anonymous":True},
"constants":{"ADMIN":"qJES0azXntYpaOXKJ97NUoA9hjluOIju","AGENT_ADDRESS":"5CHpuTvmv2k74YhGkFrdPdeV5t5DstW9DT1EuHWuQXXe","AGENT_ADDRESS_BOUND":True},
"build":{"defaultProfile":"standard","profiles":{"standard":{"landing":"smoke","origins":["sdk","dashboard"],"funding":{"aiEnvelopeMicroUsd":2500000,"infraEnvelopeMicroUsd":0,"allowPerRunEnvelope":True}}}}}
P["users/$userId"]=col("SoEarn public profile: name, color, bio, level, XP, follower counts. No balances.",
 {"username":"String","avatar":"String","bio":"String","verified":"Bool","badge":"String?","badgeUntil":"UInt?","xp":"UInt","level":"UInt","lvBase":"UInt?","xpBase":"UInt?","rep":"UInt?","followers":"UInt","following":"UInt","posts":"UInt","joinedAt":"UInt!","lastPostAt":"UInt","pinnedPost":"String?","affOf":"String?","affInv":"String?","cover":"String?","country":"String?","address":"String","refBy":"String?","version":"UInt"},
 "true",VER_NEW,VER_UP)
P["usernames/$name"]=col("Claimed usernames, one document per name.",{"ownerUserId":"String","createdAt":"UInt!"},"true",update=FNONLY)
P["posts/$postId"]=col("A feed post with live counters. Written only by the earn function.",
 {"authorId":"String!","authorName":"String","avatar":"String","text":"String!","createdAt":"UInt!","likes":"UInt","comments":"UInt","views":"UInt","eligibleViews":"UInt","img0":"String?","img1":"String?","img2":"String?","img3":"String?","gateMint":"String?","gateSymbol":"String?","gateMin":"UInt?","pollOpts":"String?","pollC":"String?","pollEnd":"UInt?","quoteOf":"String?","reposts":"UInt?","editedAt":"UInt?","version":"UInt"},
 "true",VER_NEW,VER_UP,delete=FNONLY)
P["postLocked/$postId"]=col("Holders-only post text. Function only; never readable by clients.",{"authorId":"String","text":"String!","version":"UInt"},FNONLY,VER_NEW,VER_UP,delete=FNONLY)
P["postLikes/$postId/by/$userId"]=col("One like per user per post.",{"at":"UInt!"},"@user.id != null && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)",delete=FNONLY)
P["postViews/$postId/by/$userId"]=col("One counted view per user per post. A view first seen before the viewer qualified can be paid once later, by function only.",{"at":"UInt","paid":"Bool?"},"@user.id != null && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)",update=FNONLY)
P["commentHashes/$userId/h/$hash"]=col("Fingerprint of a rewarded comment so the same text cannot earn twice.",{"at":"UInt"},OWN,create=FNONLY,update="false")
P["activity/$day/by/$userId"]=col("One document per active user per day: when they were first and last seen, active seconds, pages opened and actions used. Written by the earn function only; admin reads.",{"first":"UInt","last":"UInt","secs":"UInt","pages":"String","acts":"String"},OWN+f" || ({ADMIN})",create=FNONLY,update=FNONLY)
P["presence/$userId"]=col("Active time and tabs explored today. Written by the earn function only; decides whether a viewer counts as a genuine unique viewer.",{"day":"UInt","secs":"UInt","tabs":"String","last":"UInt"},OWN,create=FNONLY,update=FNONLY)
P["comments/$postId/list/$commentId"]=col("A comment on a post.",{"authorId":"String!","authorName":"String","avatar":"String","text":"String!","at":"UInt!","replyTo":"String?","replyToName":"String?"},"true",update="false",delete=FNONLY)
P["follows/$userId/list/$otherId"]=col("Who this user follows.",{"name":"String","at":"UInt"},"true",delete=FNONLY)
P["followers/$userId/list/$otherId"]=col("Who follows this user. first is when they first ever followed.",{"name":"String","at":"UInt","first":"UInt?"},"true",delete=FNONLY)
P["dmMsgs/$userId/with/$otherId/list/$msgId"]=col("One direct message, stored for each person in the chat. Owner and admin read.",{"from":"String!","text":"String!","at":"UInt!"},OWN+f" || ({ADMIN})",FNONLY,"false","false")
P["dmInbox/$userId/list/$otherId"]=col("A person's list of chats, private to the owner.",{"name":"String","last":"String","at":"UInt","unread":"UInt","mine":"Bool"},OWN,FNONLY,FNONLY,FNONLY)
P["dmBlocks/$userId/list/$otherId"]=col("People this user blocked from messaging them.",{"at":"UInt"},f"({OWN}) || ({FNONLY})",FNONLY,FNONLY,FNONLY)
P["dmStat/$userId"]=col("Messages sent today, for the daily limit.",{"day":"UInt","n":"UInt"},OWN,FNONLY,FNONLY,FNONLY)
P["bookmarks/$userId/list/$postId"]=col("Saved posts, private to the owner.",{"at":"UInt"},OWN,delete=FNONLY)
P["accruals/$userId/list/$id"]=col("Creator earnings waiting to be collected (views, comments, check-ins). Create-only ids stop double counting.",
 {"kind":"String!","amount":"UInt!","ref":"String","at":"UInt!","claimed":"Bool"},OWN+f" || ({FNONLY})",
 update=f"{FNONLY} && @data.claimed == false && @newData.claimed == true && @newData.amount == @data.amount",delete="false")
P["wallets/$userId"]=col("Wallet: available, pending and lifetime balances in micro-USDC. Clients can only read their own; only the earn function writes, one version at a time.",
 {"ownerUserId":"String!","available":"UInt","pending":"UInt","lifetime":"UInt","releaseAt":"UInt","version":"UInt","updatedAt":"UInt","locked":"UInt?","spent":"UInt?","hold":"UInt?","holdUntil":"UInt?","hspent":"UInt?"},OWN+f" || ({FNONLY})",VER_NEW,VER_UP)
P["ledger/$userId/items/$txId"]=col("Immutable ledger line. Created once, never changed or deleted.",
 {"kind":"String!","amount":"Int!","bucket":"String","label":"String","ref":"String","at":"UInt!"},f"({OWN}) || ({U} && {ADMIN})",update="false")
P["requests/$userId/ids/$rid"]=col("Request ids already applied, so a repeated request never pays twice.",{"at":"UInt","action":"String"},OWN,update="false")
P["bonus/$userId"]=col("Welcome bonus: locked at sign-up, released by the earn function once the user checks in and completes tasks.",{"amount":"UInt","status":"String","days":"UInt","tasks":"UInt","grantedAt":"UInt","releasedAt":"UInt?","version":"UInt"},OWN)
P["hub/$userId"]=col("Hub daily state: scan XP count, spin streak and chests. Written only by the earn function.",{"day":"UInt","scans":"UInt","spunDay":"UInt","streak":"UInt","totalSpins":"UInt","chests":"UInt","gDay":"UInt","gAdds":"UInt","version":"UInt"},OWN)
PUB="@origin.kind == 'function' && @origin.module == 'pubview'"
P["pubViews/$id"]=col("Views of a post from people who are not signed in. They never earn money. Written only by the pubview function.",{"n":"UInt!","version":"UInt!"},"true",create=f"{PUB} && @newData.version == 1",update=f"{PUB} && @newData.version == @data.version + 1")
P["gallery/$id"]=col("Community gallery item. Image is a public storage URL. Written only by the earn function.",{"authorId":"String!","authorName":"String","avatar":"String","title":"String","url":"String!","likes":"UInt","createdAt":"UInt!","week":"UInt","mint":"String?","mintedAt":"UInt?","pinnedAt":"UInt?","seo":"UInt?","seoOff":"UInt?","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["galleryLikes/$id/by/$userId"]=col("One like per user per gallery item.",{"at":"UInt!"},"@user.id != null && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)",delete=FNONLY)
P["hubBoard/$userId"]=col("Weekly Hub points for the public leaderboard. Function only.",{"name":"String","avatar":"String","week":"UInt","pts":"UInt","pWeek":"UInt?","pPts":"UInt?","day":"UInt?","dPts":"UInt?","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["hubToken/$id"]=col("Token of the day picked by the admin, with community trust votes. Function only.",{"mint":"String!","symbol":"String","name":"String","note":"String","day":"UInt","trust":"UInt","avoid":"UInt","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["hubVotes/$tid/by/$userId"]=col("One trust vote per user per token of the day.",{"v":"String!","at":"UInt!"},"@user.id != null && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)",delete=FNONLY)
P["stories/$id"]=col("A 24-hour story. Image is a public storage URL. Written only by the earn function.",{"authorId":"String!","authorName":"String","avatar":"String","url":"String!","caption":"String","createdAt":"UInt!","expiresAt":"UInt!","views":"UInt","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["storyViews/$id/by/$userId"]=col("A viewer already counted on a story. Function only.",{"at":"UInt"},"false")
P["hubCall/$day"]=col("The daily SOL call: price at the start of the day, price at the end, and how many picked each side. Function only.",{"open":"UInt","close":"UInt?","up":"UInt","down":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["hubCallPicks/$day/by/$userId"]=col("One pick per user per day. Function only.",{"v":"String","at":"UInt","paid":"Bool?"},OWN)
P["hubCallStats/$userId"]=col("A caller's record for the callers leaderboard. Function only.",{"name":"String","avatar":"String","right":"UInt","total":"UInt","streak":"UInt","wk":"UInt","wRight":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["hubStats/$userId"]=col("Weekly mints and scans for the category leaderboards. Function only.",{"name":"String","avatar":"String","wk":"UInt","mints":"UInt","scans":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["hubWatch/$userId/w/$wallet"]=col("A wallet the user watches, with a count of new transactions not yet seen. Function only.",{"label":"String","last":"String","checkedAt":"UInt","unseen":"UInt","alerts":"UInt","addedAt":"UInt!","version":"UInt"},OWN,VER_NEW,VER_UP,delete=FNONLY)
P["agents/$userId"]=col("An AI agent account: its daily task limits and today's usage. Function only.",{"about":"String","createdAt":"UInt!","maxTasks":"UInt","maxSpend":"UInt","day":"UInt","tasksToday":"UInt","spentToday":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["hubPaid/$id/by/$userId"]=col("Anti-farming marker: a like already paid points. Function only.",{"at":"UInt"},FNONLY)
P["hubPrize/$userId/w/$week"]=col("Weekly Hub prize already paid to this user. Function only.",{"amount":"UInt","at":"UInt"},OWN)
P["hubDay/$day"]=col("Hub prize budget used per day. Function only.",{"usdc":"UInt","spins":"UInt","version":"UInt"},"false")
P["skrFaucet/$userId"]=col("SKR faucet: banked amount (micro SKR) and the start of the running 24h window. Function only.",{"banked":"UInt","start":"UInt","runs":"UInt","done":"Bool?","version":"UInt"},OWN+f" || ({ADMIN})",VER_NEW,VER_UP)
P["supportThreads/$userId"]=col("Support conversation summary for one user: who spoke last and whether the admin has unread messages. Function only; the user and admin read.",{"name":"String","last":"String","lastBy":"String","unread":"Bool","at":"UInt","version":"UInt"},OWN+f" || ({ADMIN})",VER_NEW,VER_UP)
P["supportMsgs/$userId/list/$msgId"]=col("A support message between one user and the admin. Function only.",{"from":"String","text":"String","at":"UInt"},OWN+f" || ({ADMIN})",create=FNONLY,update="false")
P["reposted/$postId/by/$userId"]=col("Marks that a person reposted a post, so a plain repost happens once. Function only.",{"at":"UInt","rp":"String"},"@user.id != null && @user.id == $userId",create=FNONLY,update="false",delete=FNONLY)
P["emos/$userId"]=col("EMOS IOU balance: available, staked, lifetime, staking clock (ms) and the last month the verified grant was paid. Function only; owner reads.",{"bal":"UInt","staked":"UInt","life":"UInt","accAt":"UInt","grantKey":"String?","version":"UInt"},OWN,VER_NEW,VER_UP)
P["emosStats/$id"]=col("Total EMOS IOU given out by SoEarn, against its cap. Function only.",{"dist":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["emosLog/$userId/items/$id"]=col("EMOS IOU activity: packs opened, monthly grants, stakes. Function only; owner reads.",{"kind":"String","tier":"String?","rarity":"String?","amount":"UInt","label":"String?","at":"UInt"},OWN,FNONLY,FNONLY,delete=FNONLY)
P["emosAdj/$userId"]=col("Pending EMOS IOU correction applied when the member next opens the EMOS page. Function only; owner reads.",{"amount":"UInt","at":"UInt","version":"UInt"},OWN,FNONLY,FNONLY,delete=FNONLY)
P["emosBoard/$userId"]=col("Public EMOS IOU holding ranking: name, avatar and total held. Function only.",{"username":"String","avatar":"String","total":"UInt","version":"UInt"},"true",FNONLY,VER_UP,delete=FNONLY)
P["pollVotes/$postId/by/$userId"]=col("A vote in a poll. Readable only by the voter. Function only.",{"opt":"UInt","at":"UInt"},"@user.id != null && @user.id == $userId",create=FNONLY,update="false",delete=FNONLY)
P["commentLikes/$postId/list/$key"]=col("A like on a comment or reply. The key is the comment id and the user id. Function only.",{"cid":"String!","uid":"String!","at":"UInt"},"true",create=FNONLY,update="false",delete=FNONLY)
P["skrPayouts/$id"]=col("An SKR faucet payout request. Pending until the admin sends the SKR and marks it paid.",{"userId":"String!","username":"String","amount":"UInt","address":"String","status":"String","sig":"String?","at":"UInt","version":"UInt"},"@user.id != null && (@user.id == @data.userId || get(/guestLinks/@user.id).uid == @data.userId || "+f"{ADMIN})",VER_NEW,VER_UP)
P["i18n/$lang/s/$key"]=col("Cached translation of one fixed UI string. Written only by the earn function, readable by everyone.",{"t":"String!"},"true",create=FNONLY,update=FNONLY)
P["skrLocks/$key"]=col("One lock per SKR claim attempt (user and faucet version). Created before sending and create-only, so two claims can never both send. Function only.",{"uid":"String","at":"UInt"},ADMIN,create=FNONLY,update="false",delete=FNONLY)
P["mcfg/$week"]=col("Weekly mission board prize pool and minimum points that applied to one week. Function only.",{"pool":"UInt","min":"UInt","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["mboard/$userId"]=col("Weekly mission board points for the public leaderboard. Function only.",{"name":"String","avatar":"String","week":"UInt","pts":"UInt","pWeek":"UInt","pPts":"UInt","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["mstreak/$userId"]=col("Daily mission streak.",{"last":"UInt","count":"UInt","best":"UInt","got":"String","freezes":"UInt?","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["mwins/$userId"]=col("Weekly mission board medals. Function only.",{"gold":"UInt","silver":"UInt","bronze":"UInt","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["mPrize/$userId/w/$week"]=col("Weekly mission prize already paid to this user. Function only.",{"amount":"UInt","at":"UInt"},OWN)
P["cboard/$month"]=col("Monthly Creators board snapshot (scores of top creators). Function only.",{"m":"UInt","at":"UInt","final":"Bool","pool":"UInt","min":"UInt","rows":"String","version":"UInt"},"true",VER_NEW,VER_UP,delete=FNONLY)
P["cPrize/$userId/m/$month"]=col("Monthly Creators prize already paid to this user. Function only.",{"amount":"UInt","at":"UInt"},OWN)
P["missionShare/$userId/d/$day"]=col("One counted share per user per day. Function only.",{"at":"UInt"},OWN)
P["creators/$userId"]=col("A SoEarn Creator: joined the Creators program. Function only.",{"username":"String","joinedAt":"UInt","terms":"String","posts":"UInt","earned":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["creatorPosts/$id"]=col("A Creator post submitted for review: link, status, score and reward. Function only; owner and admin read.",{"userId":"String!","username":"String","platform":"String","url":"String","status":"String","score":"UInt","reward":"UInt","paid":"UInt","bonus":"UInt","views":"UInt","note":"String","at":"UInt","reviewedAt":"UInt","releaseAt":"UInt","wk":"UInt?","version":"UInt"},"@user.id != null && (@user.id == @data.userId || get(/guestLinks/@user.id).uid == @data.userId || "+f"{ADMIN})",VER_NEW,VER_UP)
P["creatorUrls/$hash"]=col("Stops the same post being submitted twice. Function only.",{"uid":"String","at":"UInt"},FNONLY)
P["creatorSub/$userId/d/$day"]=col("One Creator submission per user per day. Function only.",{"at":"UInt"},OWN)
P["ocMembers/$userId"]=col("Joined Original Content Rewards. Function only.",{"at":"UInt","version":"UInt"},f"({OWN}) || ({FNONLY}) || ({ADMIN})",VER_NEW,VER_UP)
P["ocWeek/$week/u/$userId"]=col("Verified engagement on an author's original posts this week. Function only.",{"views":"UInt","likes":"UInt","replies":"UInt","score":"UInt","version":"UInt"},FNONLY,VER_NEW,VER_UP)
P["ocPair/$week/k/$key"]=col("One counted engagement per pair per week. Function only.",{"at":"UInt"},FNONLY)
P["ocPay/$userId/w/$week"]=col("A weekly Original Content reward: amount, hold and status. Function only; owner reads.",{"week":"UInt","amount":"UInt","score":"UInt","status":"String","releaseAt":"UInt","version":"UInt"},f"({OWN}) || ({FNONLY})",VER_NEW,VER_UP)
P["ocBanned/$userId"]=col("A user removed from Original Content Rewards. Function only.",{"at":"UInt","on":"UInt","version":"UInt"},FNONLY)
P["ocPending/$userId"]=col("A request to join Original Content Rewards. on=1 waiting. Function only.",{"at":"UInt","on":"UInt","version":"UInt"},FNONLY)
P["ocDone/$week"]=col("A settled Original Content week. Function only.",{"at":"UInt","n":"UInt","total":"UInt","paid":"UInt"},f"{U}",FNONLY,FNONLY)
P["swapSigs/$sig"]=col("A swap signature already counted for a mission. Function only.",{"uid":"String","at":"UInt"},FNONLY)
P["swapBoxes/$userId/b/$id"]=col("A mystery SKR box earned by a swap. Function only; owner reads.",{"sig":"String","vol":"UInt","min":"UInt","max":"UInt","status":"String","reward":"UInt","at":"UInt","openedAt":"UInt?","version":"UInt"},OWN,VER_NEW,VER_UP)
P["swapBoxDay/$userId/d/$day"]=col("Boxes earned per user per day. Function only.",{"n":"UInt","version":"UInt"},FNONLY,VER_NEW,VER_UP)
P["swapBoxTotal/$day"]=col("SKR paid from swap boxes per day, for the daily budget. Function only.",{"paid":"UInt","version":"UInt"},FNONLY,VER_NEW,VER_UP)
P["creatorDay/$day"]=col("Creator submissions used today. Function only.",{"n":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["creatorWeek/$week"]=col("Creator rewards approved this week against the budget. Function only.",{"spent":"UInt","version":"UInt"},ADMIN,VER_NEW,VER_UP)
P["tgCodes/$code"]=col("A short-lived code that ties a Telegram Mini App session to a SoEarn account. Function only.",{"uid":"String","exp":"UInt","used":"Bool"},FNONLY)
P["tgLinks/$tgId"]=col("Which SoEarn account a Telegram account is linked to. Function only.",{"uid":"String","at":"UInt"},FNONLY)
P["tgProof/$userId"]=col("A verified Telegram link for this user. Function only.",{"tgId":"String","username":"String","at":"UInt"},OWN)
P["checkins/$userId"]=col("Daily check-in streak.",{"last":"UInt","streak":"UInt","best":"UInt","total":"UInt","paid":"UInt?","version":"UInt"},OWN)
P["tasks/$taskId"]=col("A paid task. Its budget is held in escrow before it opens.",
 {"creatorId":"String!","creatorName":"String","title":"String","instructions":"String","category":"String","reward":"UInt!","slots":"UInt!","filled":"UInt","approved":"UInt","pending":"UInt","rejected":"UInt","escrow":"UInt","budget":"UInt","fee":"UInt","verify":"String","proof":"String","link":"String","campaign":"Bool?","minFollowers":"UInt?","icon":"String?","imageProof":"Bool?","deadline":"UInt","status":"String","createdAt":"UInt!","version":"UInt"},
 "true",VER_NEW,VER_UP)
P["submissions/$taskId/list/$userId"]=col("One worker's progress on a task.",
 {"workerId":"String!","workerName":"String","status":"String","proof":"String","reason":"String?","at":"UInt","decidedAt":"UInt?","reward":"UInt","img0":"String?","img1":"String?","img2":"String?","img3":"String?"},
 f"{U} && ((@user.id == $userId || get(/guestLinks/@user.id).uid == $userId) || (get(/tasks/$taskId).creatorId == @user.id || get(/tasks/$taskId).creatorId == get(/guestLinks/@user.id).uid) || {ADMIN} || ({FN}))",delete=FNONLY)
P["works/$userId/list/$taskId"]=col("A worker's own list of tasks they joined, with status.",{"title":"String","reward":"UInt","status":"String","at":"UInt"},OWN,delete=FNONLY)
P["followEver/$userId/list/$otherId"]=col("First time someone ever followed this user, kept after unfollow so a re-follow does not count again. Function only.",{"at":"UInt"},FNONLY,FNONLY,FNONLY,delete=FNONLY)
P["emosBase/$month"]=col("EMOS IOU holdings when the month began, so EMOS points on the Creators board reset monthly. Function only.",{"m":"UInt","at":"UInt","data":"String"},FNONLY,FNONLY,FNONLY,delete=FNONLY)
P["squads/$squadId"]=col("A squad of 3 to 5 friends. Signed-in users can read; only the function writes.",{"name":"String","owner":"String","pic":"String?","goals":"String?","members":"String","streak":"UInt","lastWeek":"UInt","at":"UInt"},U,FNONLY,FNONLY,delete=FNONLY)
P["squadOf/$userId"]=col("Which squad this user is in. Owner read.",{"sid":"String"},OWN,FNONLY,FNONLY,delete=FNONLY)
P["sqAct/$userId/w/$week"]=col("Weekly squad checklist progress for one user. Function only; owner reads.",{"checkin":"UInt","task":"UInt","faucet":"UInt","emos":"UInt"},OWN,FNONLY,FNONLY,delete=FNONLY)
P["solPrice/$id"]=col("The latest SOL price read from the oracle, kept for 30 seconds. Function only.",{"price":"UInt","at":"UInt"},FNONLY,FNONLY,FNONLY,delete=FNONLY)
P["squadClaim/$userId/w/$week"]=col("Squad bonus already paid to this user for a week. Function only.",{"amount":"UInt","at":"UInt"},OWN,FNONLY,FNONLY,delete=FNONLY)
P["squadWeek/$week"]=col("Total squad bonus paid in a week, against the weekly budget. Function only.",{"spent":"UInt"},FNONLY,FNONLY,FNONLY,delete=FNONLY)
P["qualFollower/$userId"]=col("Whether this user has an original, unique post at least 48 hours old (counts as a real follower). Function only.",{"ok":"Bool","at":"UInt"},FNONLY,FNONLY,FNONLY,delete=FNONLY)
P["referrals/$userId/list/$otherId"]=col("People this user referred, and whether their referral has paid out.",{"name":"String","at":"UInt","qualified":"Bool","reward":"UInt"},"true")
P["missions/$userId/p/$period"]=col("Daily and weekly mission progress for one user.",{"post":"UInt","comment":"UInt","task":"UInt","checkin":"UInt","claimed":"String","share":"UInt?","launch":"UInt?","swap":"UInt?","mint":"UInt?","reply":"UInt?","tip":"UInt?","invite":"UInt?","mystery":"UInt?","pack":"UInt?","create":"UInt?","faucet":"UInt?","follow":"UInt?","deposit":"UInt?","deposit5":"UInt?","duelvote":"UInt?","duelplay":"UInt?","pack_standard":"UInt?","pack_premium":"UInt?","pack_genesis":"UInt?","chests":"String?"},OWN+f" || ({FNONLY})")
P["board/$userId"]=col("Public leaderboard totals. Earnings here are real earnings; XP rankings come from profiles.",{"username":"String","avatar":"String","earned":"UInt","tasks":"UInt","wEarned":"UInt","wk":"UInt"},"true")
P["supporters/$creatorId/list/$tipperId"]=col("Who tipped a creator and how much in total. Supporter badge source.",{"name":"String","avatar":"String","total":"UInt","at":"UInt"},"true")
P["surveys/$surveyId"]=col("A paid survey. Budget is held in escrow before it opens.",{"creatorId":"String!","creatorName":"String","title":"String!","description":"String","questions":"String","reward":"UInt!","slots":"UInt!","responses":"UInt","escrow":"UInt","budget":"UInt","fee":"UInt","minLevel":"UInt","status":"String","deadline":"UInt","createdAt":"UInt!","version":"UInt"},"true",VER_NEW,VER_UP)
P["surveyResponses/$surveyId/list/$userId"]=col("One person's answers to a survey. Create-only, so nobody answers twice.",{"workerId":"String!","workerName":"String","answers":"String","at":"UInt"},f"{U} && ((@user.id == $userId || get(/guestLinks/@user.id).uid == $userId) || (get(/surveys/$surveyId).creatorId == @user.id || get(/surveys/$surveyId).creatorId == get(/guestLinks/@user.id).uid) || {ADMIN})",update="false")
P["comps/$compId"]=col("A creator battle with a prize pool held until it ends.",{"creatorId":"String!","creatorName":"String","title":"String!","description":"String","category":"String","prize":"UInt!","fee":"UInt","entries":"UInt","status":"String","endsAt":"UInt","winners":"String","createdAt":"UInt!","version":"UInt"},"true",VER_NEW,VER_UP)
P["compEntries/$compId/list/$userId"]=col("A battle entry.",{"authorId":"String!","authorName":"String","avatar":"String","text":"String","link":"String","votes":"UInt","at":"UInt"},"true")
P["compVotes/$compId/by/$userId"]=col("One vote per person per battle. Create-only.",{"entry":"String!","at":"UInt"},"@user.id != null && ((@user.id == $userId || get(/guestLinks/@user.id).uid == $userId) || "+FN+")",update="false")
P["gigs/$gigId"]=col("A freelance service listing.",{"sellerId":"String!","sellerName":"String","avatar":"String","title":"String!","description":"String","category":"String","price":"UInt!","days":"UInt","orders":"UInt","ratingSum":"UInt","ratingCount":"UInt","status":"String","createdAt":"UInt!","version":"UInt"},"true",VER_NEW,VER_UP)
P["orders/$orderId"]=col("A gig order. The buyer's payment is held until acceptance, release or dispute resolution.",{"gigId":"String!","gigTitle":"String","buyerId":"String!","buyerName":"String","sellerId":"String!","sellerName":"String","price":"UInt!","status":"String","note":"String","delivery":"String","rating":"UInt","review":"String","createdAt":"UInt!","deliveredAt":"UInt","completedAt":"UInt","dueAt":"UInt","version":"UInt"},f"{U} && ((@data.buyerId == @user.id || @data.buyerId == get(/guestLinks/@user.id).uid) || (@data.sellerId == @user.id || @data.sellerId == get(/guestLinks/@user.id).uid) || {ADMIN})",VER_NEW,VER_UP)
P["challenges/$id"]=col("A community challenge: everyone's activity counts toward one goal.",{"title":"String","kind":"String","goal":"UInt","reward":"UInt","minContrib":"UInt","endsAt":"UInt","createdAt":"UInt"},"true",update="false")
P["challengeContrib/$id/by/$userId"]=col("One member's contribution to a challenge.",{"name":"String","count":"UInt"},"true")
P["challengeClaims/$id/by/$userId"]=col("Challenge rewards already claimed. Create-only.",{"at":"UInt"},"@user.id != null && ((@user.id == $userId || get(/guestLinks/@user.id).uid == $userId) || "+FN+")",update="false")
P["rooms/$roomId"]=col("A live room or scheduled event.",{"hostId":"String!","hostName":"String","avatar":"String","title":"String!","status":"String","startsAt":"UInt","createdAt":"UInt!","gateMint":"String?","gateSymbol":"String?","gateMin":"UInt?","version":"UInt"},"true",VER_NEW,VER_UP)
P["roomMsgs/$roomId/list/$msgId"]=col("Live room chat. Written by the earn function with a send limit.",{"authorId":"String!","authorName":"String","avatar":"String","text":"String!","at":"UInt!"},"true",update="false")
P["gatedMsgs/$roomId/list/$msgId"]=col("Chat of a holders-only room. Only members who passed the holder check can read it.",{"authorId":"String!","authorName":"String","avatar":"String","text":"String!","at":"UInt!","version":"UInt"},"@user.id != null && get(/roomMembers/$roomId/by/@user.id).ok == 1",VER_NEW,"false")
P["roomMembers/$roomId/by/$userId"]=col("People who passed a holders-only room check. Function only.",{"ok":"UInt","at":"UInt","version":"UInt"},"@user.id != null && @user.id == $userId",VER_NEW,VER_UP)
P["demoHolds/$userId"]=col("Test token balances for the demo token. Function only.",{"amount":"UInt","version":"UInt"},"false",VER_NEW,VER_UP,delete=FNONLY)
P["roomPresence/$roomId/by/$userId"]=col("Who is in a room right now. Each person writes only their own heartbeat.",{"name":"String","at":"UInt"},"true",
 create="@user.id != null && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)",update="@user.id != null && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)",delete="@user.id != null && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)")
P["throttle/$userId"]=col("Send limit for room chat and support.",{"say":"UInt","sup":"UInt","feeN":"UInt","feeDay":"UInt"},"@user.id != null && ((@user.id == $userId || get(/guestLinks/@user.id).uid == $userId) || "+FN+")")
P["proofs/$taskId/list/$userId"]=col("Proofs already used on a task, for duplicate checks.",{"key":"String","at":"UInt"},f"{U}",update="false")
P["cherryLinks/$cid"]=col("Links a Cherry account to the SoEarn guest account it signed in with. Written only after the server verifies the Cherry launch token.",{"userId":"String!","wallet":"String","at":"UInt!"},f"{U} && (@user.id == @data.userId || get(/guestLinks/@user.id).uid == @data.userId || {ADMIN})",FNONLY,FNONLY)
P["guestLinks/$guest"]=col("Which SoEarn account a Cherry guest session acts for. Written only after the server verifies Cherry's launch token.",{"uid":"String!","wallet":"String","accountId":"String","linkedAt":"UInt"},f"{U} && (@user.id == $guest || {ADMIN} || ({FN}))",FNONLY,FNONLY)
P["cherryAccounts/$accountId"]=col("One SoEarn account per Cherry ID.",{"uid":"String!","wallet":"String","updatedAt":"UInt"},f"{U} && (({ADMIN}) || ({FN}))",FNONLY,FNONLY)
P["cherryKeys/$id"]=col("Cached Cherry signing keys (public).",{"value":"String","updatedAt":"UInt"},f"{FNONLY}",FNONLY,FNONLY)
P["depositInfo/$userId"]=col("A user's deposit code and the sender wallets recognised as theirs.",{"tag":"UInt","wallets":"String","at":"UInt"},OWN)
P["depositTags/$tag"]=col("Unique deposit code to account. Create-only, so two users can never share a code.",{"userId":"String!","at":"UInt"},f"{U} && ({ADMIN} || {FN})",FNONLY,"false")
P["depositWallets/$wallet"]=col("Sender wallet to account, learned from a matched first deposit.",{"userId":"String!","at":"UInt"},f"{U} && ({ADMIN} || {FN})",FNONLY,"false")
P["stats/$id"]=col("Public community counters: members, verified, joined per day. Totals only, written by the function.",{"users":"UInt","verified":"UInt","d1":"UInt","d7":"UInt","days":"String","at":"UInt"},f"{U}",FNONLY,FNONLY)
P["duels/$id"]=col("A 1v1 creator duel: two matched USDC stakes, 7 days of votes weighted by the square root of XP, winner takes the pot minus the fee. Function only.",{"creatorId":"String","creatorName":"String","topic":"String?","stake":"UInt","targetId":"String?","targetName":"String?","challengerId":"String?","challengerName":"String?","status":"String","openUntil":"UInt","endsAt":"UInt","createdAt":"UInt","winnerId":"String?","a":"UInt","b":"UInt","votes":"UInt","fee":"UInt","imgA":"String?","capA":"String?","imgB":"String?","capB":"String?","v0":"UInt?"},f"{U}",FNONLY,f"{FNONLY} && @newData.creatorId == @data.creatorId && @newData.stake == @data.stake && (@data.status == 'open' || @data.status == 'live')",FNONLY)
P["duelVotes/$id/by/$userId"]=col("One vote per voter in a duel. The voter reads their own; the function reads all to settle.",{"side":"String","w":"UInt","at":"UInt"},f"{OWN} || ({U} && {FN})",FNONLY,"false")
P["duelSettled/$id"]=col("Created once when a duel is settled, so it can never pay twice.",{"at":"UInt"},f"{U}",FNONLY,"false")
P["duelTaken/$id"]=col("Created once when an open duel is accepted, cancelled, expired or removed, so only one of those can ever happen.",{"at":"UInt"},f"{U}",FNONLY,"false")
P["depositSeen/$key"]=col("Marker that a deposit signature was already handled. Holds no money or user data.",{"at":"UInt"},f"{U}",FNONLY,FNONLY)
P["deposits/$sigId"]=col("A verified on-chain USDC deposit. One document per transaction, so a deposit can never be credited twice.",{"userId":"String","sig":"String!","amount":"UInt","from":"String?","at":"UInt"},f"{U} && (@user.id == @data.userId || get(/guestLinks/@user.id).uid == @data.userId || {ADMIN})",f"{FNONLY}",f"{FNONLY}")
P["withdrawals/$wid"]=col("A withdrawal request. Pending until an admin reviews it.",
 {"userId":"String!","username":"String","amount":"UInt!","address":"String!","status":"String","at":"UInt!","note":"String","reviewedBy":"String?"},
 f"{U} && (@data.userId == @user.id || @data.userId == get(/guestLinks/@user.id).uid || {ADMIN})")
P["notifications/$userId/items/$noteId"]=col("A notification for one user.",{"kind":"String","text":"String","at":"UInt","read":"Bool","link":"String"},OWN,
 create=f"{FNONLY} && @newData.read == false",update=f"{U} && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)",delete=f"{U} && (@user.id == $userId || get(/guestLinks/@user.id).uid == $userId)")
P["reports/$reportId"]=col("A report about a post, comment or user. Admin reads.",{"reporterId":"String!","reporterName":"String","target":"String","reason":"String?","at":"UInt","status":"String"},f"{U} && {ADMIN}")
P["unlocks/$userId/list/$postId"]=col("Holders-only posts this user has unlocked. Owner read; function write.",{"at":"UInt"},f"{U} && (@user.id == $userId || {ADMIN})")
P["interests/$userId"]=col("This person's feed interests (topic and author scores) so For You follows them across devices. Owner read; function write.",{"data":"String","at":"UInt"},f"{U} && @user.id == $userId")
P["geo/$userId"]=col("Private device timezone, used only to suggest a country. Owner and admin read.",{"tz":"String","at":"UInt"},f"{U} && (@user.id == $userId || {ADMIN})")
P["flags/$userId"]=col("Admin hold on an account.",{"suspended":"Bool","at":"UInt","by":"String"},f"{U} && ((@user.id == $userId || get(/guestLinks/@user.id).uid == $userId) || ({ADMIN}) || ({FN}))")
P["config/$key"]=col("Platform settings and the transparent reward pool. Only the admin, through the earn function, changes settings; the pool moves only by function.",
 {"viewRate":"UInt?","commentRate":"UInt?","dailyViewCap":"UInt?","dailyCommentCap":"UInt?","minViewerAge":"UInt?","holdSecs":"UInt?","taskFeeBps":"UInt?","minReward":"UInt?","maxSlots":"UInt?","minWithdraw":"UInt?","dailyWithdraw":"UInt?","faucet":"Bool?","faucetAmount":"UInt?","checkinBase":"UInt?","cid":"String?","kind":"String?","endsAt":"UInt?","tipFeeBps":"UInt?","swapFeeBps":"UInt?","missionPool":"UInt?","missionMin":"UInt?","minWithdrawVerified":"UInt?","creatorOn":"Bool?","creatorBudget":"UInt?","creatorDaily":"UInt?","swapBoxOn":"Bool?","swapBoxCap":"UInt?","ocOn":"Bool?","ocPool":"UInt?","ocFollowers":"UInt?","ocViews":"UInt?","ocPosts":"UInt?","ocMin":"UInt?","ocCapPct":"UInt?","missionReward":"UInt?","refReward":"UInt?","cbPool":"UInt?","cbMin":"UInt?","cbWindow":"UInt?","squadBase":"UInt?","squadStep":"UInt?","squadMax":"UInt?","squadBudget":"UInt?","squadMinPts":"UInt?","squadGoal":"UInt?","squadsOn":"Bool?","squadItem":"UInt?","sqRwCheckin":"UInt?","sqRwTask":"UInt?","sqRwFaucet":"UInt?","sqRwEmos":"UInt?","sqRwMission":"UInt?","cbPostPts":"UInt?","cbFollowPts":"UInt?","cbInvitePts":"UInt?","cbEmosPer":"UInt?","cbEmosCap":"UInt?","cbPostDay":"UInt?","signups":"Bool?","deposits":"Bool?","minDeposit":"UInt?","treasury":"String?","welcomeBonus":"UInt?","welcomeBonusPool":"UInt?","welcomeBonusDays":"UInt?","welcomeBonusTasks":"UInt?","granted":"UInt?","ids":"String?","released":"UInt?","balance":"UInt?","revenue":"UInt?","paidOut":"UInt?","version":"UInt?","updatedAt":"UInt?"},
 "true",f"{FNONLY} && ($key == 'pool' && @newData.version == 1 || $key == 'bonusStats' && @newData.version == 1 || $key == 'pinned' && {ADMIN} || $key == 'global' && {ADMIN} || $key == 'challenge' && {ADMIN})",
 f"{FNONLY} && ($key == 'pool' && @newData.version == @data.version + 1 || $key == 'bonusStats' && @newData.version == @data.version + 1 || $key == 'pinned' && {ADMIN} || $key == 'global' && {ADMIN} || $key == 'challenge' && {ADMIN})")
P["auditLog/$logId"]=col("Admin audit log. Append-only.",{"actorId":"String!","action":"String","detail":"String","at":"UInt"},f"{U} && {ADMIN}",
 create=f"{FNONLY} && @newData.actorId == @user.id && {ADMIN}",update="false")
P["launchCfg/$id"]=col("Address of the Meteora launch config used for token launches. Set by admin through the earn function.",{"address":"String","at":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["launchMeta/$id"]=col("Token details for a launch, read by the public token metadata function.",{"uid":"String!","postId":"String!","name":"String!","symbol":"String!","description":"String","image":"String!","x":"String","tg":"String","at":"UInt!"},"true",create=FNONLY,update="false")
P["wins/$id"]=col("Public proof of payouts: one document per user per day per kind, shown in the feed strip. Function only.",{"uid":"String!","name":"String","avatar":"String","kind":"String","amount":"UInt","at":"UInt!"},"true",create=FNONLY,update=FNONLY,delete=FNONLY)
P["launches/$id"]=col("Tokens launched from posts.",{"mint":"String!","pool":"String!","uid":"String!","creator":"String!","postId":"String!","name":"String!","symbol":"String!","image":"String!","at":"UInt!"},"true",create=FNONLY,update=f"{FNONLY} && @newData.uid == @data.uid",delete=FNONLY)
P["launchByPost/$id"]=col("Marks a post that already launched a token.",{"mint":"String!","at":"UInt!"},"true",create=FNONLY,update="false",delete=FNONLY)
P["launchLimit/$id"]=col("Last launch time per user.",{"at":"UInt","version":"UInt"},"true",VER_NEW,VER_UP)
P["functions"]={"earn":{"auth":"@user.id != null","entry":"functions/earn/index.ts","timeout":30,"secrets":["SKR_PAYOUT_SEED","SOL_RPC_URL"]},"pubview":{"auth":"true","entry":"functions/pubview/index.ts","timeout":10},"share":{"auth":"true","entry":"functions/share/index.ts","timeout":10},"tokenmeta":{"auth":"true","entry":"functions/tokenmeta/index.ts","timeout":10},"tokenimg":{"auth":"true","entry":"functions/tokenimg/index.ts","timeout":15}}
P["postImages/$userId/files/$fileId"]={"description":"Post images uploaded by their owner, publicly readable","type":"storage","rules":{"read":"true","create":OWN,"update":"false","delete":OWN}}
json.dump(P,open("policy.json","w"),indent=2)
print(len(P))
