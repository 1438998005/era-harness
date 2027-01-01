# 第三方数据声明：era-core snake 方言差集表（src/erb/tables/era-core-snake.generated.ts）

本文件声明 `src/erb/tables/era-core-snake.generated.ts` 的来源、许可与更新方式。

**本表是方言键与参数规则的**事实性数据**（名字 / 类型 / 参数个数），不复制 era-core 的任何代码正文；该表随本库自有代码（MITNC-1.1）的许可发布，但上游 Emuera 许可对数据来源的署名要求（不得虚称原创）仍然适用。**

## 来源

| 项 | 内容 |
|---|---|
| 上游仓库 | <https://github.com/LaoBro/era-core> |
| 版本 | `38a0ec9cebc083e26be1c36b8226675bd73bad4a`（2027-01-01 浅克隆只读核对；KB 07 §7.11 / 08 #332） |
| 许可 | Emuera 式宽松许可（`Readme/License/Emuera.LICENSE.txt`，原文见下）——允许任意目的使用、修改与再分发（含商用），条件：不得虚称原创、修改须明示、保留声明 |
| 用到了什么 | `docs/reference/dialect-keys.md` 的 `snake` 方言键清单（106 键 = 85 函数 + 21 指令）；`EraCore.Core/Shared/Runtime/Script/Statements/Function/Creator.Registry.cs` 的名字→处理体映射与 `Creator*.cs` 的 `argumentTypeArrayEx` 参数规则（仅提取参数个数区间） |
| 生成方式 | `scripts/build-era-core-dialect.ts`（`npm run build:era-core-dialect -- <era-core 检出>`）；只输出主词表（Kotera builtins/opcodes）未覆盖的差集：45 个函数 + 12 条指令 |
| 增补口径 | 函数参数个数由 `ArgTypeList`（`OmitStart` / `Variadic`）推导；`MATCHALL`/`MATCHALLEX` 走源码自定义 `CheckArgumentType`（2..5，生成器内 override 表登记） |
| 与主词表的关系 | 主词表（Kotera，MIT）保持单源不变；era-core 仅补差集，两者名字不相交（`test/erb-tables.test.ts` 断言） |

### 移植/数据对照

| 本库文件 | 上游出处 |
|---|---|
| `src/erb/tables/era-core-snake.generated.ts` | 上述 `docs/reference/dialect-keys.md` + `Creator.Registry.cs` / `Creator*.cs`（经 `scripts/build-era-core-dialect.ts` 生成） |

## 上游许可原文（Emuera）

来源：`LaoBro/era-core@38a0ec9` 的 `Readme/License/Emuera.LICENSE.txt`（原样保留）：

```text
Copyright (C) 2008- MinorShift, 妊）|дﾟ)の中の人

本ソフトウェアは「現状のまま」で、明示であるか暗黙であるかを問わず、何らの保証もなく提供されます。 本ソフトウェアの使用によって生じるいかなる損害についても、作者は一切の責任を負わないものとします。 

以下の制限に従う限り、商用アプリケーションを含めて、本ソフトウェアを任意の目的に使用し、自由に改変して再頒布することをすべての人に許可します。 

1.本ソフトウェアの出自について虚偽の表示をしてはなりません。あなたがオリジナルのソフトウェアを作成したと主張してはなりません。 あなたが本ソフトウェアを製品内で使用する場合、製品の文書に謝辞を入れていただければ幸いですが、必須ではありません。 
2.ソースを変更した場合は、そのことを明示しなければなりません。オリジナルのソフトウェアであるという虚偽の表示をしてはなりません。 
3.ソースの頒布物から、この表示を削除したり、表示の内容を変更したりしてはなりません。
```

## 如何更新

```bash
git clone https://github.com/LaoBro/era-core <空目录>
git -C <空目录> checkout <commit>
cd "era-harness-plugin/packages/era-harness-core"
npm run build:era-core-dialect -- <克隆目录>
npm run typecheck && npm test
```

更新后请：① 同步本文件「版本」行与 `scripts/build-era-core-dialect.ts` 里的 `SOURCE_COMMIT`；
② 跑 `npm test`（`test/erb-tables.test.ts` 的方言覆盖率快照断言 106 键均已覆盖；如上游新增/删键需重建并更新该快照）；
③ 同步 `NOTICE/` 副本（`npm run sync:notices`）与知识库 `35`/`07` 的记录。
