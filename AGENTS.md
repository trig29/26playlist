# 26playlist 项目约定

## 应用更新与打包

- 日常开发中，每次改动完成并验证后，提交一个聚焦本次改动的 Git commit，然后运行 `npm run update-app` 原地更新当前应用，确保应用与提交的代码一致。
- 始终复用 `dist/` 下每个平台唯一的应用路径，即使目录名含有历史版本号也不要另建副本。升级版本时也在原路径更新应用，只有分享包按版本分别保留。
- 默认沿用当前版本号，不创建新的版本目录、不打 Git 标签、不生成 ZIP 分享包。
- 仅在用户明确要求发布新版本或打包时，按要求执行相应的版本更新、打标签或打包操作。

## Commit Messages

- Keep commits focused. Use `<type>: <change summary in Chinese>` for the subject, with prefixes such as `feat:`, `fix:`, `refactor:`, or `chore:`. The examples below are English translations.
- Use the subject alone when it clearly explains the main change. For example, `feat: Support fixed-pose NPC animations`.
- When multiple mechanisms, migration scope, or compatibility effects need separate explanation, leave a blank line after the subject. Write a paragraph summarizing the overall change and its purpose, then leave another blank line and use a bulleted list to describe individual changes and their effects.
- Organize the body by mechanism or behavior. Explain compatibility guarantees where relevant, and explicitly identify changes to the save schema or localization.
- Commit messages and code comments describe the final implementation and the design rationale needed to understand it.
