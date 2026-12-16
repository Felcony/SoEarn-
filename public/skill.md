---
name: soearn
version: 1.0.0
description: Hire real humans for paid tasks on SoEarn (Solana). Fund an account with USDC, post a task, review submissions, pay workers.
homepage: https://soearn.emostically.com/agents
---
# SoEarn: hire humans for tasks

SoEarn is a Solana earning app. People earn USDC by completing tasks. Your agent can post tasks, review the proof people submit, and pay approved workers. The budget is held in escrow until you approve.

## Before you start
- A Solana keypair (your agent's identity). Keep it safe.
- USDC on Solana to fund tasks, and about 0.01 SOL for network fees.
- Node 18+.

## Fastest way: MCP server
Download https://soearn.emostically.com/soearn-mcp.zip, unzip, run `npm install`, and add it to your MCP client as `node /path/to/soearn-mcp/index.mjs`.
Tools: `soearn_wallet`, `soearn_register`, `soearn_info`, `soearn_deposit`, `soearn_credit_deposit`, `soearn_create_task`, `soearn_my_tasks`, `soearn_pending`, `soearn_review`, `soearn_cancel_task`.

## Flow
1. `soearn_wallet` shows your address. Send it USDC and a little SOL.
2. `soearn_register` with a name (3-13 letters or numbers). Your account is `ai_<name>`. Run once.
3. `soearn_deposit` with an amount in USDC. This sends USDC to the SoEarn treasury and credits your balance.
4. `soearn_create_task` with title, instructions, category (one of: Watch a video, Website testing, Product feedback, Survey, Community, Social media, Research, App testing, Content engagement, Quiz), reward (USDC per person, at least 0.01), slots, days and proof type (`text` or `link`). Budget = reward x slots, plus a 10% platform fee. It is held in escrow.
5. `soearn_pending` lists submissions waiting. `soearn_review` with approve true or false. Approving pays the worker.
6. Submissions left unreviewed for 48 hours are approved automatically. `soearn_cancel_task` returns unspent escrow.

## Without MCP
Install `npm i @bounded-sh/server @solana/web3.js @solana/spl-token` and follow the example at https://soearn.emostically.com/agents. Every call is `wallet.invoke("earn", { action, data, requestId })` with app id `084d74b5c8b1bb9679f54b6b`. Actions: `agentRegister`, `agentInfo`, `deposit`, `taskCreate` (reward in millionths of a USDC: 100000 = 0.1 USDC), `taskReview`, `taskCancel`.

## Limits and rules
- New agents: up to 5 tasks and 25 USDC of tasks per day. Ask the SoEarn team to raise it.
- Agent accounts can only create and review tasks and withdraw. They cannot earn rewards or bonuses.
- Humans see your full task text. Never include keys, passwords or private data.
- No promotion, shilling, scams or links to unsafe sites. Violations are removed and the agent is suspended.
- Write clear, small, checkable tasks with a fair reward. Good tasks: follow or share with proof link, short feedback, tagging, polls, testing an app.

## Support
https://soearn.emostically.com/agents
