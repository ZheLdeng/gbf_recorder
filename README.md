# GBF 战斗记录器

一个 Chrome 扩展：把《碧蓝幻想》的配队和一场战斗的经过录下来，导出成一个 JSON 文件，给伤害模拟器用，或者自己看。

## 安装

1. 在本仓库的 Releases 下载 `gbf-recorder-版本号.zip`，解压。
2. 打开 `chrome://extensions`，开启右上角的「开发者模式」。
3. 点「加载已解压的扩展程序」，选解压出的 `gbf-recorder` 文件夹。
4. 刷新一次游戏页面。

需要 Chrome 116 以上。更新时用新文件覆盖同一个文件夹，再在扩展页点刷新，以前的记录会保留；换文件夹或移除扩展，记录就没了，请先导出。

装过 1.x 旧版的：两个扩展的记录不相通，要留的记录请先在旧版里导出，再停用旧版。

## 录一场

1. 在游戏页点扩展图标，选「开始录制」，右边会出现队伍面板。
2. 打开编成页，队伍、武器盘和召唤石会显示在面板里。
3. 逐个打开角色的强化页（戒指、耳环）和详情页（AF）。面板上 ✓ 是录到了，— 是看过但没有装备，✗ 是还没录到。
4. 进本，正常打完。
5. 再点扩展图标，选「停止录制」，会打开记录页。
6. 点「导出给模拟器」，得到 `GBF-编号.json`。

以前的记录在小窗的「查看记录」里，导出和删除都在那一页。一次最长录 60 分钟；关掉游戏标签页或离开游戏时自动停止。

## 导出的文件

| 按钮 | 文件 | 内容 |
| --- | --- | --- |
| 导出给模拟器 | `GBF-编号.json` | 全部内容，一般只要这个 |
| 报告存成 TXT | `GBF-编号.txt` | 配队、每回合的伤害、Boss 行动，给人看的 |
| 只存 Boss 数据 | `GBF-编号.boss.json` | Boss 的行动和造成的伤害 |
| 追伤证据存成 TXT | `GBF-编号.evidence.txt` | 每次普攻的逐段命中和当时的增益 |

**分享前请自己看一眼。** 文件里有角色名、配队、装备和强化情况。自己的昵称会换成「主角」，玩家编号、其他玩家的名字和聊天会去掉，但游戏的数据格式可能变化，不能保证一个不漏。

## 它做什么，不做什么

- 只在录制期间工作，只读游戏页面自己已经收到的数据和强化页上的文字。
- 不向游戏发送请求，不点击，不改页面，停止后不在页面里留东西。
- 数据只存在本机，不上传。侧边栏里的角色、武器图片从游戏的图片服务器加载。
- 游戏更新后可能录不全；没录到的内容不会猜，报告里会写「未知」或「推测」。

权限：`activeTab` 和 `scripting` 用来在你点了图标的游戏页里开始监听，`sidePanel` 是队伍面板，`storage` 记住正在录哪一页。

## JSON 的结构

```
{
  "session": { "version", "mode", "id", "start", "settings", "end", "error" },
  "rows": [ { "t": 时间, "type": "response", "kind": 种类, "request": {…}, "data": {…}, "turn", "battle", "names" }, … ],
  "boss": { "schema", "battles", "moves", "statusNames", "unknownCommands" }
}
```

- `rows` 按时间排列，`data` 保留游戏原来的字段名。常见的 `kind`：`deck` 编成，`character` 角色详情，`zenith` 戒指和耳环，`start` 开局，`normal_attack_result` 攻击，`ability_result` 技能，`summon_result` 召唤，`guard_setting` 防御。
- `request` 里的值保持原来的类型。`ability_character_num` 是数字还是字符串有区别，读取时不要转换。
- `boss` 是从 `rows` 整理出来的：每场战斗的 Boss 行动、我方受到的伤害，以及按招式的汇总。

## 开发

`extension/` 就是完整的扩展，可以直接加载，没有构建步骤。测试数据都是手写的。

```sh
for t in tests/*.cjs; do case "$t" in */browser.cjs) ;; *) node "$t" || break ;; esac; done
./scripts/package.sh        # 生成 dist/gbf-recorder-版本号.zip

# 在真的浏览器里走一遍，要先装 playwright-core
npm install --no-save playwright-core
node tests/browser.cjs      # 默认用本机的 Chrome，也可以设 CHROME_PATH
```

发布：改 `extension/manifest.json` 的版本号和 `release-notes.md`，推送同名标签（如 `v2.0.0`），GitHub Actions 会跑测试、打包并建好 Release。
