// 本文件由 scripts/build-reference.ts 生成，请勿手工修改。
//
// 数据来源：https://github.com/qirchen421/emuera.sk.doc  docs/Reference、docs/Emuera、docs/tutorial/*.zh.md
// 上游版本：ab05a9852c744b5632c2c25058ea6e11f9465b7d
// 许可：CC BY-NC 4.0（http://creativecommons.org/licenses/by-nc/4.0/）
//       与自有代码的 MITNC-1.1 分开管理，见 NOTICE-emuera-sk-doc.md
import type { ReferenceEntry } from '../types.js';

export const ENTRIES_PART_02: readonly ReferenceEntry[] = [
  {
    "id": "CBGREMOVERANGE",
    "title": "CBGREMOVERANGE",
    "names": [
      "CBGREMOVERANGE"
    ],
    "signatures": [
      {
        "name": "CBGREMOVERANGE",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "解除由 CBGSETG、CBGSETSPRITE、CBGSETBUTTONSPRITE 命令设置的图像中，Z深度在 zMin 以上 zMax 以下（含）的图像。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tint CBGREMOVERANGE zMin, zMax\n    ```\n\t解除由 `CBGSETG`、`CBGSETSPRITE`、`CBGSETBUTTONSPRITE` 命令设置的图像中，Z深度在 `zMin` 以上 `zMax` 以下（含）的图像。\n\n!!! hint \"提示\"\n\n    该函数同时支持在命令和表达式中使用。",
    "sourcePath": "docs/Reference/CBGREMOVERANGE.zh.md"
  },
  {
    "id": "CBGSETBMAPG",
    "title": "CBGSETBMAPG",
    "names": [
      "CBGSETBMAPG"
    ],
    "signatures": [
      {
        "name": "CBGSETBMAPG",
        "params": "`int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "将gID指定的Graphics设置为客户端区域的按钮映射。",
    "body": "!!! info \"API\"\n\n    ```erb\n    int CBGSETBMAPG gID\n    ```\n    将`gID`指定的`Graphics`设置为客户端区域的按钮映射。\n    此处设置的按钮映射会影响`CBGSETBUTTONSPRITE`命令及`INPUTMOUSEKEY`命令。\n    按钮映射图像不会显示，但会像`CBGSETG`命令设置的图像一样，使画面左下角与图像左下角对齐进行放置。\n    鼠标光标正下方的按钮映射图像的颜色，将被识别为按钮的值。\n    但是，当颜色的Alpha值不为255（透明或半透明）时，将不会被识别为按钮的值。\n\n!!! hint \"提示\"\n\n    该函数同时支持命令和表达式函数两种形式。",
    "sourcePath": "docs/Reference/CBGSETBMAPG.zh.md"
  },
  {
    "id": "CBGSETBUTTONSPRITE",
    "title": "CBGSETBUTTONSPRITE",
    "names": [
      "CBGSETBUTTONSPRITE"
    ],
    "signatures": [
      {
        "name": "CBGSETBUTTONSPRITE",
        "params": "`int`, `string`, `string`, `int`, `int`, `zDepth`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": [
          "`int`, `string`, `string`, `int`, `int`, `zDepth`, `string`"
        ]
      }
    ],
    "summary": "此命令与CBGSETBMAPG命令设置的按钮映射联动，用于设置可选择的按钮。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tint CBGSETBUTTONSPRITE button, spriteName, spriteNameB, x, y, zDepth\n\tint CBGSETBUTTONSPRITE button, spriteName, spriteNameB, x, y, zDepth, tooltip\n    ```\n\t此命令与`CBGSETBMAPG`命令设置的按钮映射联动，用于设置可选择的按钮。\n\t当鼠标正下方的按钮映射图像颜色的`0xRRGGBB`值与参数`button`相等时，将显示`spriteNameB`指定的精灵；其他情况下，则显示`spriteName`指定的精灵。\n\t`spriteName`或`spriteNameB`可以指定为空字符串，这种情况下，在非选中或选中状态将不显示任何内容。\n\t`x, y, zdepth`参数与`CBGSETSPRITE`命令相同。请注意，基准位置`(x,y) = (0,0)`是屏幕左下角与图像左下角重合的位置。\n\t可选地，可以通过`tooltip`参数指定选中该按钮时显示的工具提示字符串。\n\t可以为同一个`button`值分配多个`CBGSETBUTTONSPRITE`命令，并且按钮的位置无需与图像位置一致。\n\t在这种情况下，工具提示的显示与图像的`x, y`位置无关，将优先显示在设置了工具提示字符串的精灵中`zDepth`值最大的那个（最先被绘制、看起来在最底层的精灵）。\n\n!!! hint \"提示\"\n\n    命令和表达式函数均支持。",
    "sourcePath": "docs/Reference/CBGSETBUTTONSPRITE.zh.md"
  },
  {
    "id": "CBGSETG",
    "title": "CBGSETG",
    "names": [
      "CBGSETG"
    ],
    "signatures": [
      {
        "name": "CBGSETG",
        "params": "`int`, `int`, `int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "将指定gID的Graphics设置为在客户端区域内显示。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tint CBGSETG gID, x, y, zDepth\n    ```\n    将指定`gID`的`Graphics`设置为在客户端区域内显示。\n    当`x`和`y`指定为0时，图像左下角将与客户端区域的左下角对齐显示。\n    `x`的正方向为右，`y`的正方向为下，`zDepth`的正方向为屏幕纵深方向（向里）。\n    `zDepth`必须指定非零值。通常的文字绘制相当于`zDepth==0`，如果`zDepth`为负值，则会在文字的前方绘制。\n\n!!! hint \"提示\"\n\n    此函数同时支持作为命令和表达式内函数使用。\n\n### 相关项目\n- CBGSETSPRITE\n- CBGCLEAR",
    "sourcePath": "docs/Reference/CBGSETG.zh.md"
  },
  {
    "id": "CBGSETSPRITE",
    "title": "CBGSETSPRITE",
    "names": [
      "CBGSETSPRITE"
    ],
    "signatures": [
      {
        "name": "CBGSETSPRITE",
        "params": "`string`, `int`, `int`, `int`(, `int`, `int`, `int`, `var`)",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "将指定资源名 spriteName 对应的精灵（sprite）设置为在客户端区域显示。",
    "body": "!!! info \"API\"\n\n    ```erb\n    int CBGSETSPRITE, spriteName, x, y, zDepth{, width, height, opacity, colorMatrix}\n    ```\n\n    将指定资源名 `spriteName` 对应的精灵（sprite）设置为在客户端区域显示。\n    当 `x` 和 `y` 指定为 0 时，精灵将显示在客户端区域的左下角，且其左下角与区域左下角对齐。\n    `x` 轴正方向为右，`y` 轴正方向为下，`zDepth` 轴正方向为屏幕向里（远离观察者）。\n    `zDepth` 必须指定非零值。通常的文字绘制相当于 `zDepth==0`，若 `zDepth` 为负值，则精灵将绘制在文字的前方。\n\n    **Skia（SkiaSharp版）扩展参数**（第5个参数起，均可省略）：\n\n    | 参数 | 类型 | 默认值 | 说明 |\n    | :--- | :--- | :----- | :--- |\n    | `width` | `int` | `0` | 目标宽度。0 表示使用 Sprite 原始宽度 |\n    | `height` | `int` | `0` | 目标高度。0 表示使用 Sprite 原始高度 |\n    | `opacity` | `int` | `255` | 不透明度（0～255）。255 为完全不透明 |\n    | `colorMatrix` | `var` | `null` | 5×5 颜色矩阵数组引用（如 `CM_GRAY:0:0`）。省略则不应用颜色变换 |\n\n    - `opacity` 为整数 0～255，引擎内部会除以 255 转为浮点数。\n    - `colorMatrix` 传递二维/三维整数数组的起始地址（如 `CM:0:0` 或 `CM_PRESET:0:0:0`），引擎读取 5×5 子矩阵并除以 256 转为浮点数。\n\n    !!! warning \"注意\"\n        - `zDepth` 不可为 0。\n        - `colorMatrix` 参数在 WINAPI 模式下不支持。\n\n!!! hint \"提示\"\n\n    此函数同时支持作为命令和表达式函数使用。\n\n!!! example \"示例\"\n\n    ```erb\n    @SYSTEM_TITLE\n        ; 基本渲染：在 (0,0) 位置以 depth=1 显示 Sprite\n        CBGSETSPRITE \"pet_1\", 0, 0, 1\n\n        ; 缩放 + 透明度：缩放到 200x200，约 78% 不透明\n        CBGSETSPRITE \"pet_2\", 100, 50, 2, 200, 200, 200\n\n        ; 颜色矩阵：灰度效果\n        #DIM CM_GRAY, 5, 5\n        CM_GRAY:0:0 =  77, 150,  29,   0,   0\n        CM_GRAY:1:0 =  77, 150,  29,   0,   0\n        CM_GRAY:2:0 =  77, 150,  29,   0,   0\n        CM_GRAY:3:0 =   0,   0,   0, 256,   0\n        CM_GRAY:4:0 =   0,   0,   0,   0, 256\n        CBGSETSPRITE \"pet_3\", 300, 50, 3, 150, 150, 255, CM_GRAY:0:0\n\n        ; 作为表达式调用\n        RESULT = CBGSETSPRITE(\"pet_1\", 0, 0, 1)\n        PRINTVL RESULT\n    ```\n\n### 相关项目\n- CBGSETG\n- CBGCLEAR",
    "sourcePath": "docs/Reference/CBGSETSPRITE.zh.md"
  },
  {
    "id": "CHARATU",
    "title": "CHARATU",
    "names": [
      "CHARATU"
    ],
    "signatures": [
      {
        "name": "CHARATU",
        "params": "`string`, `int`",
        "returns": "`string`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "获取字符串中指定位置字符的式中函数CHARATU",
    "body": "!!! info \"API\"\n\n    ```erb\n\tstring CHARATU string, position\n    ```\n\t获取字符串中指定位置字符的式中函数`CHARATU`\n\n\t\tCHARATU(<参照字符串>, [获取字符位置])\n\n    获取字符串中指定位置的字符\n　　处理系统采用Unicode编码\n\n!!! hint \"提示\"\n\n    该功能同时支持指令和表达式函数两种形式。\n\n!!! example \"示例\"\n\n    ```erb\n    @SYSTEM_TITLE\n\t\t#DIMS HOGES = \"いろはにほ\"\n\n\t\tREPEAT 5\n\t\t\tPRINTFORML %CHARATU(HOGES, COUNT)%\n\t\tREND\n\t\tWAIT\n    ```\n    ```text\n\tい\n\tろ\n\tは\n\tに\n\tほ\n    ```\n\n### 相关项目\n- SUBSTRING",
    "sourcePath": "docs/Reference/CHARATU.zh.md"
  },
  {
    "id": "CHKCHARADATA",
    "title": "CHKCHARADATA",
    "names": [
      "CHKCHARADATA"
    ],
    "signatures": [
      {
        "name": "CHKCHARADATA",
        "params": "`string`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "返回 dat 文件夹内由 chara_*.dat 表示的文件名所对应的数据信息。",
    "body": "!!! info \"API\"\n\n    ```erb\n    int CHKCHARADATA filename\n    ```\n    返回 dat 文件夹内由 `chara_*.dat` 表示的文件名所对应的数据信息。\n    如果可以加载则返回 0，如果因某些原因无法加载则返回非 0 值。\n    此外，如果可以加载，则将存档数据的备注赋值给 `RESULTS:0`；如果无法加载，则将原因赋值给 `RESULTS:0`。\n\n!!! hint \"提示\"\n\n    同时支持指令和表达式函数两种形式。\n\n### 相关项目\n- SAVECHARA\n- LOADCHARA",
    "sourcePath": "docs/Reference/CHKCHARADATA.zh.md"
  },
  {
    "id": "CHKDATA",
    "title": "CHKDATA",
    "names": [
      "CHKDATA"
    ],
    "signatures": [
      {
        "name": "CHKDATA",
        "params": "`int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "将saveID所指定编号的文件数据信息赋值给RESULT:0和RESULTS:0。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tint CHKDATA saveID\n    ```\n\t将`saveID`所指定编号的文件数据信息赋值给`RESULT:0`和`RESULTS:0`。\n\t`RESULT:0`可取得以下值。仅在值为`0`时，可以加载该文件。\n\n    - 0 - 该文件可加载。\n    - 1 - 指定文件不存在。\n    - 2 - 游戏代码不匹配。（数据中[gamebase.csv的`代码`](../Emuera/variables.md#gamebasecsv)值不同）\n    - 3 - 版本不匹配。（数据中[gamebase.csv的`版本`](../Emuera/variables.md#gamebasecsv)值不同，且不属于可兼容的版本）\n    - 4 - 文件存在上述之外的其他问题。\n\n    当 `RESULT:0` 为 `0` 时，`RESULTS:0` 会被代入存档数据的注释（在 `@SAVEINFO` 中使用 `PUTFORM` 输入的字符串，或 `SAVEDATA` 的第二个参数）。\n        当 `RESULT:0` 不为 `0` 时，`RESULTS:0` 会被代入诸如 `存档数据的版本不同` 之类的错误信息。\n        另外，`RESULT:1` 会被代入存档数据的版本号。\n        当文件不存在或发生游戏代码不匹配等错误时，其值为 `0`；当版本不匹配或数据正常时，则代入数据内的版本值。\n        另外，如果在调用 `CHKDATA` 时并非处于向 `RESULT:0` 赋值的过程中（例如 `RESULT:0 = CHKDATA(LOCAL)`），\n        则 `RESULT:0` 会被代入存档数据的时间戳（例如，2009年3月28日13时5分23秒678毫秒会表示为 `RESULT = 20090328130523678`）。\n\n!!! hint \"提示\"\n\n    该函数同时支持作为命令和表达式函数使用。\n\n### 相关项目\n- SAVEDATA\n- LOADDATA\n- FIND_CHARADATA",
    "sourcePath": "docs/Reference/CHKDATA.zh.md"
  },
  {
    "id": "CLEARIMAGELAYER",
    "title": "CLEARIMAGELAYER / CLEARIMAGELAYER_ALL",
    "names": [
      "CLEARIMAGELAYER",
      "CLEARIMAGELAYER_ALL"
    ],
    "signatures": [
      {
        "name": "CLEARIMAGELAYER",
        "params": "`int`",
        "returns": "无",
        "engines": [
          "skia"
        ],
        "overloads": []
      },
      {
        "name": "CLEARIMAGELAYER_ALL",
        "params": "无",
        "returns": "无",
        "engines": [
          "skia"
        ],
        "overloads": []
      }
    ],
    "summary": "仅命令语法可用。",
    "body": "!!! info \"API\"\n\n    ```erb\n    CLEARIMAGELAYER depth\n    CLEARIMAGELAYER_ALL\n    ```\n\n    - **CLEARIMAGELAYER**：清除指定 `depth` 的 `SETIMAGELAYER` 图层。\n    - **CLEARIMAGELAYER_ALL**：清除所有 `SETIMAGELAYER` 图层。\n\n    | 参数 | 类型 | 说明 |\n    | :--- | :--- | :--- |\n    | `depth` | int | 要清除的图层深度值 |\n\n    !!! warning \"注意\"\n        - 仅支持命令语法，不支持表达式调用。\n        - `CLEARIMAGELAYER` 清除的图层可通过再次调用 `SETIMAGELAYER` 重新创建。\n        - 这两个命令仅影响 `SETIMAGELAYER` 创建的图层，不影响 `CBGSETSPRITE` 或 `SETBGIMAGE` 创建的背景图。\n\n!!! hint \"提示\"\n\n    仅命令语法可用。\n\n!!! example \"示例\"\n\n    ```erb\n    @SYSTEM_TITLE\n        SETIMAGELAYER \"pet_1\", 1\n        SETIMAGELAYER \"pet_2\", 2\n\n        ; 清除指定图层\n        CLEARIMAGELAYER 1\n\n        ; 检测是否已清除\n        PRINTVL EXISTSIMAGELAYER(1)\n        PRINTVL EXISTSIMAGELAYER(2)\n\n        ; 清除所有图层\n        CLEARIMAGELAYER_ALL\n    ```\n    ```text\n    0\n    1\n    ```\n\n### 相关项\n- SETIMAGELAYER\n- EXISTSIMAGELAYER",
    "sourcePath": "docs/Reference/CLEARIMAGELAYER.zh.md"
  },
  {
    "id": "CLEARLINE",
    "title": "CLEARLINE",
    "names": [
      "CLEARLINE"
    ],
    "signatures": [
      {
        "name": "CLEARLINE",
        "params": "`int`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "删除指定行数的字符串（行数的计数方式与LINECOUNT相同）。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tCLEARLINE line\n    ```\n\t删除指定行数的字符串（行数的计数方式与`LINECOUNT`相同）。\n\t行数是指从`PRINTL`等命令开始到发生换行为止的内容算作一行。\n\t请注意，即使一个长字符串被分割成多行显示，也会被整体视为一行。\n\n!!! hint \"提示\"\n\n    仅命令支持两种方式。\n\n!!! example \"示例\"\n\n    ```erb\n    @SYSTEM_TITLE\n\t\tPRINTL SSS\n\t\tPRINTL OOO\n\t\tPRINTL UUU\n\t\tPRINTL NNN\n\t\tPRINTL DDD\n\t\tPRINTL VVV\n\t\tPRINTL OOO\n\t\tPRINTL LLL\n\t\tPRINTL TTT\n\t\tCLEARLINE 8\n\t\tPRINTL EEE\n\t\tPRINTW XXX\n    ```\n    ```text\n\tSSS\n\tEEE\n\tXXX\n    ```\n\n### 相关项目\n- REUSELASTLINE",
    "sourcePath": "docs/Reference/CLEARLINE.zh.md"
  },
  {
    "id": "CLEARMEMORY",
    "title": "CLEARMEMORY",
    "names": [
      "CLEARMEMORY"
    ],
    "signatures": [
      {
        "name": "CLEARMEMORY",
        "params": "`void`",
        "returns": "`int`",
        "engines": [
          "ee"
        ],
        "overloads": []
      }
    ],
    "summary": "释放内存，并返回释放的内存量（单位为 byte）。",
    "body": "!!! info \"API\"\n\n    ```erb\n    int CLEARMEMORY\n    ```\n\n    释放内存，并返回释放的内存量（单位为 byte）。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n    在运行 `LOADDATA`、`DELCHARA`、重启 Emuera 这三种情况之后使用效果比较好，其他场景下就没什么效果了。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        REPEAT 10000\n            ADDVOIDCHARA\n        REND\n        DELALLCHARA\n        PRINTFORMW CLEARMEMORY 已执行完成，合计释放了 {CLEARMEMORY()/1024/1024} MB 的内存\n    ```\n\n    ```text\n    CLEARMEMORY 已执行完成，合计释放了 840 MB 的内存\n    ```\n\n### 相关项目\n- GETMEMORYUSAGE",
    "sourcePath": "docs/Reference/CLEARMEMORY.zh.md"
  },
  {
    "id": "CLEARTEXTBOX",
    "title": "CLEARTEXTBOX",
    "names": [
      "CLEARTEXTBOX"
    ],
    "signatures": [
      {
        "name": "CLEARTEXTBOX",
        "params": "无",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "清除最底部输入栏中的所有文本。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tCLEARTEXTBOX\n    ```\n\t清除最底部输入栏中的所有文本。\n\n!!! hint \"提示\"\n\n    仅支持指令形式。",
    "sourcePath": "docs/Reference/CLEARTEXTBOX.zh.md"
  },
  {
    "id": "CLIENTFIELD",
    "title": "CLIENTWIDTH, CLIENTHEIGHT",
    "names": [
      "CLIENTWIDTH",
      "CLIENTHEIGHT",
      "INT",
      "CLIENTFIELD"
    ],
    "signatures": [
      {
        "name": "CLIENTWIDTH",
        "params": "无",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CLIENTHEIGHT",
        "params": "无",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "获取客户端区域（窗口绘图区域）的当前宽度或高度。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tint CLIENTWIDTH\n\tINT CLIENTHEIGHT\n    ```\n    获取客户端区域（窗口绘图区域）的当前宽度或高度。\n    此数值不包含窗口边框、菜单栏、滚动条或文本输入区域的宽度或高度。\n    请注意，`CLIENTHEIGHT` 的值可能在游戏过程中被用户更改。\n\n!!! hint \"提示\"\n\n    该函数同时支持在指令和表达式中使用。",
    "sourcePath": "docs/Reference/CLIENTFIELD.zh.md"
  },
  {
    "id": "COLOR_FROM",
    "title": "COLOR_FROMNAME, COLOR_FROMRGB",
    "names": [
      "COLOR_FROMNAME",
      "COLOR_FROMRGB",
      "COLOR_ROMRGB",
      "COLOR_FROM"
    ],
    "signatures": [
      {
        "name": "COLOR_FROMNAME",
        "params": "`string`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "COLOR_FROMRGB",
        "params": "`int`, `int`, `int`",
        "returns": "`string`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "COLOR_FROMNAME 将给定的参数作为颜色名进行判断，并返回 0xRRGGBB 格式的数值。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tint COLOR_FROMNAME colorName\n\tstring COLOR_ROMRGB R, G, B\n    ```\n\t`COLOR_FROMNAME` 将给定的参数作为颜色名进行判断，并返回 `0xRRGGBB` 格式的数值。\n\t如果不存在对应的颜色名，则返回 -1。\n\n\t`COLOR_FROMRGB` 将给定的 `R, G, B` 值作为 `0xRRGGBB` 格式的数值返回。\n\t如果参数超出 `0-255` 的范围，将发生错误。\n\n!!! hint \"提示\"\n\n    同时支持指令和表达式函数。\n\n### 相关项目\n- SETCOLOR",
    "sourcePath": "docs/Reference/COLOR_FROM.zh.md"
  },
  {
    "id": "CONTINUE",
    "title": "CONTINUE, BREAK",
    "names": [
      "CONTINUE",
      "BREAK",
      "LOOPINSTRUCTION",
      "LOOPENDINSTRUCTION"
    ],
    "signatures": [
      {
        "name": "CONTINUE",
        "params": "无",
        "returns": "无",
        "engines": [
          "eramaker"
        ],
        "overloads": []
      },
      {
        "name": "BREAK",
        "params": "无",
        "returns": "无",
        "engines": [
          "eramaker"
        ],
        "overloads": []
      }
    ],
    "summary": "可在 REPEAT、FOR、WHILE、DO 内部使用的循环控制指令。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tloopInstruction\n\t\tCONTINUE\n\t\tBREAK\n\tloopendInstruction\n    ```\n    可在 `REPEAT`、`FOR`、`WHILE`、`DO` 内部使用的循环控制指令。\n    `CONTINUE` 在执行时会返回到循环开始行，对于 `REPEAT` 和 `FOR` 循环，还会递增或递减对应的计数变量。\n    `BREAK` 在执行时会中断后续的循环处理，并跳转到循环结束行。\n\n!!! hint \"提示\"\n\n    仅支持指令形式。\n\n!!! example \"例\"\n\n    ```erb\n\t@SYSTEM_TITLE\n\t\tREPEAT 5\n\t\t\tSIF COUNT == 2\n\t\t\t\tCONTINUE\n\t\t\tSIF COUNT == 4\n\t\t\t\tBREAK\n\t\t\tPRINTFORML {COUNT}\n\t\tREND\n\t\tPRINTFORML {COUNT}\n\n\t\tDO\n\t\t\tCOUNT++\n\t\t\tIF UNICODE(COUNT) == \"A\"\n\t\t\t\tFOR COUNT, COUNT, COUNT+26\n\t\t\t\t\tPRINTFORM %UNICODE(COUNT)%\n\t\t\t\tNEXT\n\t\t\t\tBREAK\n\t\t\tENDIF\n\t\tLOOP 1\n\t\tWAIT\n    ```\n    ```text\n\t0\n\t1\n\t3\n\t5\n\tABCDEFGHIJKLMNOPQRSTUVWXYZ\n    ```",
    "sourcePath": "docs/Reference/CONTINUE.zh.md"
  },
  {
    "id": "CONVERT",
    "title": "CONVERT",
    "names": [
      "CONVERT"
    ],
    "signatures": [
      {
        "name": "CONVERT",
        "params": "`int`, `int`",
        "returns": "`string`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "※处只能填入2、8、10、16。",
    "body": "!!! info \"API\"\n\n    ```erb\n\n\tstring CONVERT value, ※\n    ```\n\t※处只能填入2、8、10、16。\n\t返回将第一个参数表示为2、8、10或16进制数的字符串。\n\n!!! hint \"提示\"\n\n    同时支持指令和表达式函数两种形式。\n\n### 相关项目\n- [变量的规格与一览>常量的表示](../Emuera/variables.md#_3)",
    "sourcePath": "docs/Reference/CONVERT.zh.md"
  },
  {
    "id": "COPYCHARA",
    "title": "COPYCHARA",
    "names": [
      "COPYCHARA"
    ],
    "signatures": [
      {
        "name": "COPYCHARA",
        "params": "`int`, `int`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "将第一个参数指定的登记编号 (CharaID) 角色的所有数据复制到第二个参数指定的登记编号 (CharaID) 角色。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tCOPYCHARA charaID, charaID\n    ```\n\t将第一个参数指定的登记编号 (CharaID) 角色的所有数据复制到第二个参数指定的登记编号 (CharaID) 角色。\n\n!!! hint \"提示\"\n\n    仅支持指令形式。",
    "sourcePath": "docs/Reference/COPYCHARA.zh.md"
  },
  {
    "id": "CSV_STATUS",
    "title": "CSV状态获取函数",
    "names": [
      "CSVBASE",
      "CSVCSTR",
      "CSVABL",
      "CSVTALENT",
      "CSVMARK",
      "CSVEXP",
      "CSVRELATION",
      "CSVJUEL",
      "CSVEQUIP",
      "CSVCFLAG",
      "CSV_STATUS"
    ],
    "signatures": [
      {
        "name": "CSVBASE",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVCSTR",
        "params": "`int`, `int`",
        "returns": "`string`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVABL",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVTALENT",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVMARK",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVEXP",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVRELATION",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVJUEL",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVEQUIP",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVCFLAG",
        "params": "`int`, `int`",
        "returns": "`int`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "这是直接调用 CSV 中定义的值的函数。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tCSVBASE charaNo, index\n\tCSVCSTR charaNo, index\n\tCSVABL charaNo, index\n\tCSVTALENT charaNo, index\n\tCSVMARK charaNo, index\n\tCSVEXP charaNo, index\n\tCSVRELATION charaNo, index\n\tCSVJUEL charaNo, index\n\tCSVEQUIP charaNo, index\n\tCSVCFLAG charaNo, index\n    ```\n\t这是直接调用 CSV 中定义的值的函数。\n\t第一参数为角色注册编号 (NO)，第二参数为各变量的索引。\n\t`CSVCSTR` 会将字符串赋值给 `RESULTS`，其他函数则将数值赋值给 `RESULT`。\n\n!!! hint \"提示\"\n\n    同时支持指令和表达式函数两种形式。\n\n!!! example \"例\"\n\n\t``` { title Chara0.csv }\n\t番号,0\n\t名前,絵夢 江良\n\t呼び名,江良\n\n\t能力,0,3\n\t経験,1,200\n\tCSTR,2,このキャラはテスト用キャラです\n\t```\n    ```erb\n    @SYSTEM_TITLE\n\t\tPRINTFORMW %CSVNAME(0)%のABL:0={CSVABL(0, 0)} EXP:1={CSVEXP(0, 1)} %CSVCSTR(0, 2)%\n    ```\n    ```text\n\t絵夢 江良のABL:0=3 EXP:1=200 このキャラはテスト用キャラです\n    ```\n\n### 相关项目\n- CSVNAME系列",
    "sourcePath": "docs/Reference/CSV_STATUS.zh.md"
  },
  {
    "id": "CSVNAME",
    "title": "CSVNAME系",
    "names": [
      "CSVNAME",
      "CSVCALLNAME",
      "CSVNICKNAME",
      "CSVMASTERNAME"
    ],
    "signatures": [
      {
        "name": "CSVNAME",
        "params": "`int`",
        "returns": "`string`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVCALLNAME",
        "params": "`int`",
        "returns": "`string`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVNICKNAME",
        "params": "`int`",
        "returns": "`string`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "CSVMASTERNAME",
        "params": "`int`",
        "returns": "`string`",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "这是直接调用 CSV 中定义的 NAME、CALLNAME、NICKNAME、MASTERNAME 的函数。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tCSVNAME charaNo\n\tCSVCALLNAME charaNo\n\tCSVNICKNAME charaNo\n\tCSVMASTERNAME charaNo\n    ```\n\t这是直接调用 CSV 中定义的 `NAME`、`CALLNAME`、`NICKNAME`、`MASTERNAME` 的函数。\n\t当你想要获取未拥有角色的名字等情况时可以使用。\n\t第一个参数是角色注册编号 (NO)（`NO` 对应的那个）。\n\n!!! hint \"提示\"\n\n    同时支持作为指令和表达式函数使用。\n\n!!! example \"示例\"\n    ``` { title Chara0.csv }\n    番号,0\n    名前,絵夢 江良\n    呼び名,江良\n    ```\n\n    ```erb\n    @SYSTEM_TITLE\n        PRINTFORMW 角色注册编号 (NO) 0的全名:%CSVNAME(0)% 称呼名:%CSVCALLNAME(0)%\n    ```\n    ```text\n    角色注册编号 (NO) 0的全名:絵夢 江良 称呼名:江良\n    ```\n\n### 相关项目\n- CSV状态获取类\n- GETCSVNOBY系 — 从名字查编号（逆操作）\n- [动态解析与反射](../tutorial/dynamic-reflection.zh.md) — CSVNAME 属于第一代\"固定映射\"",
    "sourcePath": "docs/Reference/CSVNAME.zh.md"
  },
  {
    "id": "CUPCHECK",
    "title": "CUPCHECK",
    "names": [
      "CUPCHECK"
    ],
    "signatures": [
      {
        "name": "CUPCHECK",
        "params": "`int`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "CUPCHECK 是 CUP、CDOWN 对应的 UPCHECK。",
    "body": "!!! info \"API\"\n\n    ```erb\n    CUPCHECK charaID\n    ```\n    CUPCHECK 是 CUP、CDOWN 对应的 UPCHECK。\n    　格式：CUPCHECK <角色>\n    　内容：对参数指定的角色执行 UPCHECK，仅此而已。\n    当然，不会受到 UP、DOWN 的影响。此外，UPCHECK 会显示结果，但 CUPCHECK 产生的结果不会显示。\n\n!!! hint \"提示\"\n\n    仅支持指令。\n\n### 相关项目\n- UPCHECK",
    "sourcePath": "docs/Reference/CUPCHECK.zh.md"
  },
  {
    "id": "CUSTOMDRAWLINE",
    "title": "CUSTOMDRAWLINE, DRAWLINEFORM",
    "names": [
      "CUSTOMDRAWLINE",
      "DRAWLINEFORM",
      "CUSTOMDRALINE"
    ],
    "signatures": [
      {
        "name": "CUSTOMDRAWLINE",
        "params": "`string`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "DRAWLINEFORM",
        "params": "`formedString`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "使用指定的字符串显示一行分隔符。DRAWLINEFORM 支持 FORM 语法。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tCUSTOMDRALINE string\n\tDRAWLINEFORM formedString\n    ```\n\t使用指定的字符串显示一行分隔符。DRAWLINEFORM 支持 FORM 语法。\n\n!!! hint \"提示\"\n\n    仅支持作为指令使用。\n\n!!! example \"例\"\n\n    ```erb\n    @SYSTEM_TITLE\n\t\tCUSTOMDRAWLINE *\n\t\tDRAWLINEFORM {123+211}\n\t\tWAIT\n    ```\n    ```text\n\t************************************************************************************************************************************************\n\t334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334334\n    ```\n\n### 相关项目\n- DRAWLINE",
    "sourcePath": "docs/Reference/CUSTOMDRAWLINE.zh.md"
  },
  {
    "id": "CVARSET",
    "title": "CVARSET",
    "names": [
      "CVARSET",
      "REPEAT",
      "REND"
    ],
    "signatures": [
      {
        "name": "CVARSET",
        "params": "`charaVariable`(, `int`, `int`, `int`, `int`)",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "此命令用于对指定已注册角色，向其角色变量的特定元素赋值。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tCVARSET characterVariable, index, value, startID, endID\n    ```\n\t此命令用于对指定已注册角色，向其角色变量的特定元素赋值。\n\t对于第一参数指定的变量，针对第四参数及之后参数指定的已注册角色，将第三参数指定的值赋给第二参数指定的元素。\n\t对于`NAME`、`ISASSI`等一维数组变量，第二参数不影响处理。因此，若不省略第三参数，请指定一个适当的值。\n\t若省略第三参数，则赋值`0`或空字符串。\n\t若也省略第二参数，则赋值给第`0`个元素。\n\t若省略第四参数及之后的参数，则对所有已注册角色赋值。\n\n    ```erb\n\tCVARSET CFLAG, 10, 123\n\t```\n\n\t此脚本与以下代码等效。\n\n    ```erb\n    REPEAT CHARANUM\n\t    CFLAG:COUNT:10 = 123\n    REND\n    ```\n\n!!! hint \"提示\"\n\n    仅支持命令形式。\n\n### 相关项目\n- VARSET",
    "sourcePath": "docs/Reference/CVARSET.zh.md"
  },
  {
    "id": "DEBUGPRINT",
    "title": "DEBUGPRINT 系列",
    "names": [
      "DEBUGPRINT",
      "DEBUGPRINTL",
      "DEBUGPRINTFORM",
      "DEBUGPRINTFORML",
      "DEBUGCLEAR"
    ],
    "signatures": [
      {
        "name": "DEBUGPRINT",
        "params": "`string`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "DEBUGPRINTL",
        "params": "`string`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "DEBUGPRINTFORM",
        "params": "`formedString`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "DEBUGPRINTFORML",
        "params": "`formedString`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "DEBUGCLEAR",
        "params": "无",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "DEBUG 系列命令仅在以调试模式启动时才会执行。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tDEBUGPRINT string\n\tDEBUGPRINTL string\n\tDEBUGPRINTFORM formedString\n\tDEBUGPRINTFORML formedString\n    ```\n\t`DEBUG` 系列命令仅在以[调试模式](../Emuera/debug.zh.md)启动时才会执行。\n\t在非调试模式下，这些命令不会执行任何操作。\n\t在非调试模式下，甚至不会对参数进行解析，因此即使<格式化字符串>中存在错误，也不会引发错误。\n\n\t`DEBUGPRINT` 系列命令分别与 `PRINT` 命令和 `PRINTL` 命令具有相同的功能。\n\t不同之处在于，它们的输出目标是调试控制台，而非主控制台。\n\t此外，它们不受 `SKIPDISP` 命令的影响，也无法使用 `n` 参数。\n\n    `DEBUGCLEAR` 会删除调试控制台中的所有 PRINT 内容。\n\n!!! hint \"提示\"\n\n    仅支持命令形式。",
    "sourcePath": "docs/Reference/DEBUGPRINT.zh.md"
  },
  {
    "id": "DELALLCHARA",
    "title": "DELALLCHARA",
    "names": [
      "DELALLCHARA",
      "REPEAT",
      "DELCHARA",
      "REND"
    ],
    "signatures": [
      {
        "name": "DELALLCHARA",
        "params": "无",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "删除所有已注册的角色。 效果等同于以下脚本：",
    "body": "!!! info \"API\"\n\n    ```erb\n\tDELALLCHARA\n    ```\n\t删除所有已注册的角色。 效果等同于以下脚本：\n\n    ```erb\n\tREPEAT CHARANUM\n\t\tDELCHARA 0\n\tREND\n\t```\n\n!!! hint \"提示\"\n\n    仅支持作为命令使用。\n\n### 相关项目\n- DELCHARA",
    "sourcePath": "docs/Reference/DELALLCHARA.zh.md"
  },
  {
    "id": "DELCHARA",
    "title": "DELCHARA",
    "names": [
      "DELCHARA"
    ],
    "signatures": [
      {
        "name": "DELCHARA",
        "params": "`int`(, `int`,...)",
        "returns": "无",
        "engines": [
          "eramaker",
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "删除指定ID的角色。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tDELCHARA charaID(, charaID,...)\n    ```\n    删除指定ID的角色。\n\t在`Emuera`中，可以一次性删除多个角色。\n\n!!! hint \"提示\"\n\n    仅支持指令形式。\n\n!!! example \"例\"\n\n    ```erb\n    @SYSTEM_TITLE\n\t\t;假设登记编号 (CharaID) 0的角色名为浩之，是主人公。\n\t\t;假设角色注册编号 (NO) 3的角色名为智子，编号5的角色名为蕾米，编号6的角色名为琴音\n\t\tPRINTFORML 当前存在的角色有{CHARANUM}人。\n\t\tADDCHARA 3\n\t\tADDCHARA 5\n\t\tADDCHARA 6\n\t\tPRINTFORML 当前存在的角色有{CHARANUM}人。\n\t\tREPEAT CHARANUM\n\t\t\tPRINTFORML {COUNT}号是%NAME:COUNT%。\n\t\tREND\n\t\tDELCHARA 2\n\t\tPRINTFORML 当前存在的角色有{CHARANUM}人。\n\t\tREPEAT CHARANUM\n\t\tPRINTFORML {COUNT}号是%NAME:COUNT%。\n\t\t\tREND\n\t```\n    ```text\n\t当前存在的角色有1人。\n\t当前存在的角色有4人。\n\t0号是浩之。\n\t1号是智子。\n\t2号是蕾米。\n\t3号是琴音。\n\t当前存在的角色有3人。\n\t0号是浩之。\n\t1号是智子。\n\t2号是琴音。\n    ```\n\n### 相关项目\n- ADDCHARA\n- DELALLCHARA",
    "sourcePath": "docs/Reference/DELCHARA.zh.md"
  },
  {
    "id": "DELDATA",
    "title": "DELDATA",
    "names": [
      "DELDATA"
    ],
    "signatures": [
      {
        "name": "DELDATA",
        "params": "`int`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "删除由 saveID 指定编号的文件数据。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tDELDATA saveID\n    ```\n\t删除由 `saveID` 指定编号的文件数据。\n\t即使文件不存在也不会报错。\n\n!!! hint \"提示\"\n\n    仅支持指令形式。",
    "sourcePath": "docs/Reference/DELDATA.zh.md"
  },
  {
    "id": "DISABLE_INPUT_MACRO",
    "title": "DISABLE_INPUT_MACRO ![](../assets/images/IconSK.webp)",
    "names": [
      "DISABLE_INPUT_MACRO"
    ],
    "signatures": [
      {
        "name": "DISABLE_INPUT_MACRO",
        "params": "无",
        "returns": "`integer`",
        "engines": [
          "skia"
        ],
        "overloads": []
      }
    ],
    "summary": "关闭所有输入（textbox + SEQUENCEINPUT）的宏解析。调用后，输入按字面整段喂入，不再解析 (...) 重复宏，不再按 \\n 拆分，也不再处理 \\e MesSkip。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tint DISABLE_INPUT_MACRO\n    ```\n    关闭所有输入（textbox + SEQUENCEINPUT）的宏解析。调用后，输入按字面整段喂入，不再解析 `(...)` 重复宏，不再按 `\\n` 拆分，也不再处理 `\\e` MesSkip。\n\n    - 默认状态为宏解析开启（与原版 PressEnterKey 一致）\n    - 可通过 `ENABLE_INPUT_MACRO` 恢复默认行为\n    - 返回值始终为 `0`\n\n!!! warning \"注意\"\n\n    由于 `CanRestructure = false`，不会成为常量折叠的对象。\n\n### 相关项目\n- ENABLE_INPUT_MACRO\n- SEQUENCEINPUT\n- INPUT",
    "sourcePath": "docs/Reference/DISABLE_INPUT_MACRO.zh.md"
  },
  {
    "id": "DO",
    "title": "DO-LOOP",
    "names": [
      "DO",
      "LOOP"
    ],
    "signatures": [
      {
        "name": "DO",
        "params": "无",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "LOOP",
        "params": "`int`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "REPEAT～REND 和 FOR～NEXT 一样，是一种循环结构。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tDO\n\tLOOP bool\n    ```\n\t`REPEAT～REND` 和 `FOR～NEXT` 一样，是一种循环结构。\n\t与 C 语言的 `do～while`、VB 的 `do～loop while` 结构类似，只要 `LOOP` 的 `bool` 不为 `0`，就会继续执行循环。\n\t其特点是，与 `WHILE～WEND` 不同，它至少会执行一次。\n\t另外，在 `DO～LOOP` 内执行 `CONTINUE` 时，如果 `LOOP` 的条件不满足，则会直接跳出 `LOOP`。请注意，执行 `CONTINUE` 后不一定会返回到 `DO` 语句。\n\t此外，如果通过 `GOTO` 等命令直接跳转到 `DO～LOOP` 内部，在正常到达 `LOOP` 时会进行条件判断，如果 `bool` 不为 `0`，则会循环回 `DO`。\n\n!!! hint \"提示\"\n\n    仅支持命令。",
    "sourcePath": "docs/Reference/DO.zh.md"
  },
  {
    "id": "DOTRAIN",
    "title": "DOTRAIN",
    "names": [
      "DOTRAIN",
      "SIF",
      "RETURN",
      "RESULT",
      "TRYCALLFORM"
    ],
    "signatures": [
      {
        "name": "DOTRAIN",
        "params": "`int`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "强制进行TRAIN的命令。",
    "body": "!!! info \"API\"\n\n    ```erb\n    DOTRAIN trainNo\n    ```\n    强制进行`TRAIN`的命令。\n    仅在`@EVENTTRAIN`、`@SHOW_STATUS`、`@SHOW_USERCOM`、`@USERCOM`、`@EVENTCOMEND`及从这些函数中调用的函数内可用。\n    参数指定的编号对应于`train.csv`中定义的编号。\n    其行为与选择命令时相同：初始化`UP`、`DOWN`等变量，将参数赋值给`SELECTCOM`，调用`@EVENTCOM`，调用`@COM{SELECTCOM}`……依此流程进行。\n\n    若参数小于`0`或大于等于`TRAINNAME`的元素数量，则会发生错误，但除此之外不会进行其他检查。\n    即使参数是`train.csv`中未定义的数字，也会强制尝试执行。\n    此外，不会调用`@COM_ABLE`，而是强制执行。\n    如有必要，请在`DOTRAIN`之前执行如下检查：\n\n    ```erb\n    SIF ( X < 0 || X >= VARSIZE(\"TRAINNAME\") || TRAINNAME:X == \"\" )\n        RETURN\n    RESULT = 1\n    TRYCALLFORM COM_ABLE{X}\n    SIF RESULT == 0\n        RETURN\n    DOTRAIN X\n    ```\n    相反地，也可以使用 `DOTRAIN` 来自行实现 `TRAIN` 命令。\n    例如，将 `train.csv` 留空，通过 `@SHOW_USERCOM` 自行显示，并在 `@USERCOM` 中执行 `DOTRAIN`。\n    或者，也可以不将 `train.csv` 留空，而是让所有的 `@COM_ABLE` 都返回 `0`。\n    除了修改 `@COM_ABLE`，还可以删除所有的 `@COM_ABLE`，并将 [`_replace.csv` 的 `COM_ABLE初始值`](../Emuera/replace.zh.md) 设置为 `0`。\n    另外，如果在 `CALLTRAIN` 的处理过程中执行了 `DOTRAIN`，则 `CALLTRAIN` 的剩余部分将无效。\n\n!!! hint \"提示\"\n\n    仅支持命令。\n\n### 相关项目\n- CALLTRAIN",
    "sourcePath": "docs/Reference/DOTRAIN.zh.md"
  },
  {
    "id": "DRAWLINE",
    "title": "DRAWLINE",
    "names": [
      "DRAWLINE"
    ],
    "signatures": [
      {
        "name": "DRAWLINE",
        "params": "无",
        "returns": "无",
        "engines": [
          "eramaker"
        ],
        "overloads": []
      }
    ],
    "summary": "从屏幕右端到左端用 - 画一条线",
    "body": "!!! info \"API\"\n\n    ```erb\n\tDRAWLINE\n    ```\n    从屏幕右端到左端用 `-` 画一条线\n\n!!! hint \"提示\"\n\n    仅支持指令形式。\n\n!!! example \"例\"\n\n    ```erb\n    @SYSTEM_TITLE\n\t\tDRAWLINE\n\t\tWAIT\n    ```\n    ```text\n\t------------------------------------------------------------------------------------------------------------------------------------------------\n    ```\n\n### 相关项目\n- CUSTOMDRAWLINE",
    "sourcePath": "docs/Reference/DRAWLINE.zh.md"
  },
  {
    "id": "DT_CELL",
    "title": "DataTable 单元格管理相关函数",
    "names": [
      "DT_CELL_GET",
      "DT_CELL_GETF",
      "DT_CELL_GETS",
      "DT_CELL_ISNULL",
      "DT_CELL_SET",
      "DT_CELL"
    ],
    "signatures": [
      {
        "name": "DT_CELL_GET",
        "params": "`string`, `int`, `string`(, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_CELL_GETF",
        "params": "`string`, `int`, `string`(, `int`)",
        "returns": "`float`",
        "engines": [
          "skia"
        ],
        "overloads": []
      },
      {
        "name": "DT_CELL_GETS",
        "params": "`string`, `int`, `string`(, `int`)",
        "returns": "`string`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_CELL_ISNULL",
        "params": "`string`, `int`, `string`(, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_CELL_SET",
        "params": "`string`, `int`, `string`(, `any`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "操作 DataTable（数据库，基于 DataTable 类）单元格的函数。",
    "body": "!!! info \"API\"\n\n\t```erb\n\tint DT_CELL_GET dataTableName, row, columnName(, asId)\n\tfloat DT_CELL_GETF dataTableName, row, columnName(, asId)\n\tstring DT_CELL_GETS dataTableName, row, columnName(, asId)\n\tint DT_CELL_ISNULL dataTableName, row, columnName(, asId)\n\tint DT_CELL_SET dataTableName, row, columnName(, value, asId)\n\t```\n\n\t操作 `DataTable`（数据库，基于 [`DataTable`](https://learn.microsoft.com/zh-cn/dotnet/api/system.data.datatable?view=netframework-4.8) 类）单元格的函数。\n\n\t- `DT_CELL_GET`：返回 `dataTableName` 对应的 `DataTable` 中行 `row` 的列 `columnName` 的整数值。失败时返回 `0`。\n\t- `DT_CELL_GETF`：返回 `dataTableName` 对应的 `DataTable` 中行 `row` 的列 `columnName` 的浮点数值。失败时返回 `0.0`。\n\t- `DT_CELL_GETS`：返回 `dataTableName` 对应的 `DataTable` 中行 `row` 的列 `columnName` 的字符串值。失败时返回空字符串。\n\t\t- 若 `asId` 为 `1`，操作的行为 `id` 列的值等于 `row` 的行。\n\t\t- 若 `asId` 其它值或被省略，操作的行为第 `row` 行（起始行为第0行）。\n\t- `DT_CELL_ISNULL`：若名为 `dataTableName` 的 `DataTable` 的 `row` 行 `columnName` 列的值为空（不同于整数和字符串）时返回 `1`。\n\t\t- 返回值为 `0` 时，所查询的值不为空。\n\t\t- 返回值为 `-1` 时，指定的 `DataTable` 本身就不存在。\n\t\t- 返回值为 `-2` 时，指定的行或列不存在。\n\t- `DT_CELL_SET`：将名为 `dataTableName` 的 `DataTable` 的 `row` 行 `columnName` 列的单元格赋值为 `value`。若省略 `value`，赋值为空。根据列的类型自动判定 `value` 的类型（整数列接受整数、浮点数列接受浮点数、字符串列接受字符串）。\n\t\t- 返回值为 `1` 时，赋值成功。\n\t\t- 返回值为 `0` 时，尝试设置 `id` 列的值。\n\t\t- 返回值为 `-1` 时，指定的 `DataTable` 本身就不存在。\n\t\t- 返回值为 `-2` 时，`value` 的类型与该单元格的类型不符。\n\t\t- 返回值为 `-3` 时，指定的行或列不存在。\n\n\t!!! warning \"注意\"\n\n\t\t不能编辑 `id` 列的值。\n\n!!! hint \"提示\"\n\n\t命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n\t```erb\n\t@SYSTEM_TITLE\n\t\t#DIM id\n\n\t\tDT_CREATE \"db\"\n\t\tDT_COLUMN_ADD \"db\", \"name\"\n\t\tDT_COLUMN_ADD \"db\", \"height\", \"int16\"\n\t\tDT_COLUMN_ADD \"db\", \"age\", \"int16\"\n\n\t\tid = DT_ROW_ADD(\"db\", \"name\", \"Name1\", \"age\", 11)\n\t\tDT_ROW_ADD \"db\", \"name\", \"Name2\", \"age\", 21, \"height\", 164\n\t\tDT_ROW_ADD \"db\", \"name\", \"Name3\", \"age\", 18, \"height\", 159\n\t\tDT_ROW_ADD \"db\", \"name\", \"Name4\", \"age\", 33, \"height\", 180\n\t\tDT_ROW_ADD \"db\", \"name\", \"Name5\", \"age\", 18, \"height\", 172\n\n\t\tPRINTFORML 第1行的height列的值为\\@DT_CELL_ISNULL(\"db\", id, \"height\", 1)==1?空#非空\\@\n\n\t\tDT_CELL_SET \"db\", 0, \"height\", 132\n\n\t\tPRINTFORM 第1行 - 姓名：%DT_CELL_GETS(\"db\", 0, \"name\")%\n\t\tPRINTFORM 年龄：{DT_CELL_GET(\"db\", 0, \"age\")}\n\t\tPRINTFORML 身高：{DT_CELL_GET(\"db\", 0, \"height\")}\n\n\t\tONEINPUT\n\t```\n\t```text\n\t第1行的height列的值为空\n\t第1行 - 姓名：Name1 年龄：11 身高：132\n\t```",
    "sourcePath": "docs/Reference/DT_CELL.zh.md"
  },
  {
    "id": "DT_COLUMN",
    "title": "DataTable 列管理相关函数",
    "names": [
      "DT_COLUMN_ADD",
      "DT_COLUMN_EXIST",
      "DT_COLUMN_REMOVE",
      "DT_COLUMN_LENGTH",
      "DT_COLUMN_OPTIONS",
      "DT_COLUMN_NAMES",
      "DT_COLUMN"
    ],
    "signatures": [
      {
        "name": "DT_COLUMN_ADD",
        "params": "`string`, `string`(, `any`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_COLUMN_EXIST",
        "params": "`string`, `string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_COLUMN_REMOVE",
        "params": "`string`, `string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_COLUMN_LENGTH",
        "params": "`string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_COLUMN_OPTIONS",
        "params": "`string`, `string`, `keyword`, `any`([,`keyword`, `any`] ...)",
        "returns": "无",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_COLUMN_NAMES",
        "params": "`string`(, `ref` `string[]`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "DataTable （数据库，基于 DataTable 类）的列的操作相关的一系列函数。",
    "body": "!!! info \"API\"\n\n    ```erb\n    int DT_COLUMN_ADD dataTableName, columnName(, type, nullable)\n    int DT_COLUMN_EXIST dataTableName, columnName\n    int DT_COLUMN_REMOVE dataTableName, columnName\n    int DT_COLUMN_LENGTH dataTableName\n    int DT_COLUMN_OPTIONS dataTableName, columnName, option, optionValue([, option, optionValue] ...)\n    ```\n\n    `DataTable` （数据库，基于 [`DataTable`](https://learn.microsoft.com/zh-cn/dotnet/api/system.data.datatable?view=netframework-4.8) 类）的列的操作相关的一系列函数。\n\n    - `DT_COLUMN_ADD`：为名为 `dataTableName` 的 `DataTable` 添加 `columnName` 列。`columnName` 已经存在时，返回 `0`；若创建成功，返回 `1`。\n        - `type` 用于指定该列存储的数据的类型。\n            - `1`（整数）/ `int8`（字符串）：8位带符号整数\n            - `2`（整数）/ `int16`（字符串）：16位带符号整数\n            - `3`（整数）/ `int32`（字符串）：32位带符号整数\n            - `4`（整数）/ `int64`（字符串）：64位带符号整数\n            - `5`（整数）/ `string`（字符串）：字符串（默认值）\n        - `nullable` 为 `0` 以外的数（默认值）时，该列的数据可以为空。\n    - `DT_COLUMN_EXIST`：判断在名为 `dataTableName` 的 `DataTable` 中是否存在 `columnName` 列。若存在，返回存储类型对应的数值（参照 `DT_COLUMN_ADD` 的 `type` 参数）。否则返回 `0`。\n    - `DT_COLUMN_REMOVE`：将名为 `dataTableName` 的 `DataTable` 中断 `columnName` 列删除。若删除成功，返回 `1`。\n    - `DT_COLUMN_LENGTH`：返回名为 `dataTableName` 的 `DataTable` 的列数。若指定的 `DataTable` 本身就不存在，返回 `-1`。\n    - `DT_COLUMN_OPTIONS`：对名为 `dataTableName` 的 `DataTable` 的 `columnName` 列的设置项进行设置。`option` 无视大小写。\n        - `option` 为 `DEFAULT`：设定指定列的默认值。\n    - `DT_COLUMN_NAMES`：对名为 `dataTableName` 的 `DataTable` 的列名依次赋值给 `outputArray`。若 `outputArray` 被省略，则次赋值给 `RESULTS`。返回列数。\n\n    !!! warning \"注意\"\n\n        不能删除列 `id` 。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。`DT_COLUMN_OPTIONS` 只支持命令形式。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n\n        DT_CREATE \"db\"\n        DT_COLUMN_ADD \"db\", \"name\"\n        DT_COLUMN_ADD \"db\", \"height\", \"int16\"\n        DT_COLUMN_ADD \"db\", \"age\", \"int16\"\n\n        DT_COLUMN_OPTIONS \"db\", \"age\", DEFAULT, 5\n\n        DT_ROW_ADD \"db\", \"name\", \"Name1\", \"age\", 11, \"height\", 132\n        DT_ROW_ADD \"db\", \"name\", \"Name2\", \"height\", 164\n        DT_ROW_ADD \"db\", \"name\", \"Name3\", \"age\", 18, \"height\", 159\n        DT_ROW_ADD \"db\", \"name\", \"Name4\", \"age\", 33, \"height\", 180\n        DT_ROW_ADD \"db\", \"name\", \"Name5\", \"age\", 18, \"height\", 172\n\n        PRINT 列名：\n        FOR LOCAL, 0, DT_COLUMN_NAMES(\"db\")\n            PRINTFORM %RESULTS:LOCAL%\n        NEXT\n        PRINTL\n\n        PRINTFORML 列数：{DT_COLUMN_LENGTH(\"db\")}，列「age」是否存在：{DT_COLUMN_EXIST(\"db\", \"age\")}\n\n        PRINTFORML %DT_CELL_GETS(\"db\", 1, \"name\")%的年龄为{DT_CELL_GET(\"db\", 1, \"age\")}\n\n        DT_COLUMN_REMOVE \"db\", \"age\"\n\n        PRINTFORML 列数：{DT_COLUMN_LENGTH(\"db\")}，列「age」是否存在：{DT_COLUMN_EXIST(\"db\", \"age\")}\n\n        ONEINPUT\n    ```\n    ```text\n    列名：id name height age\n    列数：4，列「age」是否存在：2\n    Name2的年龄为5\n    列数：3，列「age」是否存在：0\n    ```",
    "sourcePath": "docs/Reference/DT_COLUMN.zh.md"
  },
  {
    "id": "DT_MANAGE",
    "title": "DataTable 管理相关函数",
    "names": [
      "DT_CREATE",
      "DT_EXIST",
      "DT_RELEASE",
      "DT_CLEAR",
      "DT_NOCASE",
      "DT_MANAGE"
    ],
    "signatures": [
      {
        "name": "DT_CREATE",
        "params": "`string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_EXIST",
        "params": "`string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_RELEASE",
        "params": "`string`",
        "returns": "`1`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_CLEAR",
        "params": "`string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_NOCASE",
        "params": "`string`, `int`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "DataTable （数据库，基于 DataTable 类）的创建 / 删除 / 判断是否存在 / 数据清除 / 大小写无视设定相关的一系列函数。",
    "body": "!!! info \"API\"\n\n    ```erb\n    int DT_CREATE dataTableName\n    int DT_EXIST dataTableName\n    1 DT_RELEASE dataTableName\n    int DT_CLEAR dataTableName\n    int DT_NOCASE dataTableName, ignoreCase\n    ```\n\n    `DataTable` （数据库，基于 [`DataTable`](https://learn.microsoft.com/zh-cn/dotnet/api/system.data.datatable?view=netframework-4.8) 类）的创建 / 删除 / 判断是否存在 / 数据清除 / 大小写无视设定相关的一系列函数。\n\n    - `DT_CREATE`：生成名为 `dataTableName` 的 `DataTable`。\n        如果已经存在名为 `dataTableName` 的 `DataTable`（创建失败），返回 `0`；若创建成功，返回 `1`。\n    - `DT_EXIST`：判断是否存在名为 `dataTableName` 的 `DataTable`，若存在，返回 `1`；否则返回 `0`。\n    - `DT_RELEASE`：删除名为 `dataTableName` 的 `DataTable`。\n    - `DT_CLEAR`：删除名为 `dataTableName` 的 `DataTable` 中保存的所有行（不会清除列的设置），返回 `1`。若指定的 `DataTable` 本身就不存在，返回 `-1`。\n    - `DT_NOCASE`：设置名为 `dataTableName` 的 `DataTable` 在 `DT_SELECT` 函数处理字符串比较时是否无视大小写。返回 `1`。若指定的 `DataTable` 本身就不存在，返回 `-1`。\n        - `ignoreCase` 为 `0` 时（默认值）：大小写敏感\n        - `ignoreCase` 为其它值时：无视大小写\n\n    !!! warning \"注意\"\n\n        生成 `DataTable` 之后会自动添加 `id` 列。若需要保存进存档文件请参考「`XML`、`MAP`、`DataTable` 保存功能」。「タイトル画面へ戻る（返回标题界面）」或 [`RESETDATA`](https://osdn.net/projects/emuera/wiki/excom#h5-RESETDATA) 后会自动删除。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        PRINTFORML DataTable「db」是否存在：{DT_EXIST(\"db\")}\n        DT_CREATE \"db\"\n        PRINTSL RESULT ? \"创建成功\" # \"已经存在\"\n        DT_CREATE \"db\"\n        PRINTSL RESULT ? \"创建成功\" # \"已经存在\"\n\n        CALL GEN_DB_DATA\n\n        PRINTFORML DataTable「db」中的数据：{DT_ROW_LENGTH(\"db\")}行ｘ{DT_COLUMN_LENGTH(\"db\")}列\n        PRINTFORML 「name」以「n」开头的列数：{DT_SELECT(\"db\", \"name LIKE 'n%'\")}\n        DT_NOCASE \"db\", 1\n        PRINTFORML 「name」以「n」开头的列数：{DT_SELECT(\"db\", \"name LIKE 'n%'\")}\n        DT_CLEAR \"db\"\n        PRINTFORML DataTable「db」中的数据：{DT_ROW_LENGTH(\"db\")}行ｘ{DT_COLUMN_LENGTH(\"db\")}列\n\n        RESETDATA ; すべてのDataTableが自動的に削除される\n\n        DT_CREATE \"db\"\n        PRINTSL RESULT ? \"创建成功\" # \"已经存在\"\n        PRINTFORML DataTable「db」是否存在：{DT_EXIST(\"db\")}\n        DT_RELEASE \"db\"\n        PRINTFORML DataTable「db」是否存在：{DT_EXIST(\"db\")}\n\n        ONEINPUT\n\n    @GEN_DB_DATA\n        DT_COLUMN_ADD \"db\", \"name\"\n        DT_COLUMN_ADD \"db\", \"height\", \"int16\"\n        DT_COLUMN_ADD \"db\", \"age\", \"int16\"\n\n        DT_ROW_ADD \"db\", \"name\", \"Name1\", \"age\", 11, \"height\", 132\n        DT_ROW_ADD \"db\", \"name\", \"Name2\", \"age\", 21, \"height\", 164\n        DT_ROW_ADD \"db\", \"name\", \"Name3\", \"age\", 18, \"height\", 159\n        DT_ROW_ADD \"db\", \"name\", \"Name4\", \"age\", 33, \"height\", 180\n        DT_ROW_ADD \"db\", \"name\", \"Name5\", \"age\", 18, \"height\", 172\n    ```\n    ```text\n    DataTable「db」是否存在：0\n    创建成功\n    已经存在\n    DataTable「db」中的数据：5行ｘ4列\n    「name」以「n」开头的列数：0\n    「name」以「n」开头的列数：5\n    DataTable「db」中的数据：0行ｘ4列\n    创建成功\n    DataTable「db」是否存在：1\n    DataTable「db」是否存在：0\n    ```",
    "sourcePath": "docs/Reference/DT_MANAGE.zh.md"
  },
  {
    "id": "DT_ROW",
    "title": "DataTable 行管理相关函数",
    "names": [
      "DT_ROW_ADD",
      "DT_ROW_SET",
      "DT_ROW_REMOVE",
      "DT_ROW_LENGTH",
      "DT_ROW"
    ],
    "signatures": [
      {
        "name": "DT_ROW_ADD",
        "params": "`string`([, `string`, `any`] ...)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`string`, `ref` `string[]`, `ref` `any[]`, `int`"
        ]
      },
      {
        "name": "DT_ROW_SET",
        "params": "`string`, `int`, `string`, `any`([, `string`, `any`] ...)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`string`, `int`, `ref` `string[]`, `ref` `any[]`, `int`"
        ]
      },
      {
        "name": "DT_ROW_REMOVE",
        "params": "`string`, `int`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`string`, `ref` `int[]`, `int`"
        ]
      },
      {
        "name": "DT_ROW_LENGTH",
        "params": "`string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "DataTable （数据库，基于 DataTable 类）的行的操作相关的一系列函数。",
    "body": "!!! info \"API\"\n\n    ```erb\n    a. int DT_ROW_ADD dataTableName, ([, columnName, columnValue] ...)\n    b. int DT_ROW_ADD dataTableName, columnNames, columnValues, count\n\n    a. int DT_ROW_SET dataTableName, idValue, ([, columnName, columnValue] ...)\n    b. int DT_ROW_ADD dataTableName, idValue, columnNames, columnValues, count\n\n    a. int DT_ROW_REMOVE dataTableName, idValue\n    b. int DT_ROW_REMOVE dataTableName, idValues, count\n\n    int DT_ROW_LENGTH dataTableName\n    ```\n\n    `DataTable` （数据库，基于 [`DataTable`](https://learn.microsoft.com/zh-cn/dotnet/api/system.data.datatable?view=netframework-4.8) 类）的行的操作相关的一系列函数。\n\n    - `DT_ROW_ADD`：为名为 `dataTableName` 的 `DataTable` 添加行。若指定的 `DataTable` 本身就不存在，返回 `-1`。\n        1. 添加新行，将该行的 `columnName` 列赋值为 `columnValue`，返回该行的 `id` 列的值。可以传入多组 `columnName`・`columnValue`。\n        2. 添加新行，依次从 `columnNames` 中取出行名，从 `columnValues` 中取出值，为对应行赋值，最大重复 `count` 次。返回该行的 `id` 列的值。\n    - `DT_ROW_SET`：修改名为 `dataTableName` 的 `DataTable` 的 `id` 为 `idValue` 的行。若指定的 `DataTable` 本身就不存在，返回 `-1`。\n        1. 将该行的 `columnName` 列的值设置为 `columnValue`，返回编辑成功的值的总数。可以传入多组 `columnName`・`columnValue`。\n        2. 依次从 `columnNames` 中取出行名，从 `columnValues` 中取出值，为对应行赋值，最大重复 `count` 次。返回编辑成功的值的总数。\n    - `DT_ROW_REMOVE`：将名为 `dataTableName` 的 `DataTable` 中的行删除。若指定的 `DataTable` 本身就不存在，返回 `-1`。\n        1. 删除 `id` 列的值为 `idValue` 的行。若删除成功，返回 `1`。\n        2. 依次将 `id` 与 `idValues` 的元素的值相等的行删除，最大重复 `count` 次。若删除成功，返回删除的行的数量。\n    - `DT_ROW_LENGTH`：返回名为 `dataTableName` 的 `DataTable` 的行数。若指定的 `DataTable` 本身就不存在，返回 `-1`。\n\n    !!! warning \"注意\"\n\n        不能编辑 `id` 列的值。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIM id\n        #DIMS columnNames = \"age\", \"height\"\n        #DIM columnValues = 11, 132\n\n        DT_CREATE \"db\"\n        DT_COLUMN_ADD \"db\", \"name\"\n        DT_COLUMN_ADD \"db\", \"height\", \"int16\"\n        DT_COLUMN_ADD \"db\", \"age\", \"int16\"\n\n        id = DT_ROW_ADD(\"db\", \"name\", \"Name1\")\n        DT_ROW_SET \"db\", id, columnNames, columnValues, 2\n        DT_ROW_ADD \"db\", \"name\", \"Name2\", \"age\", 21, \"height\", 164\n        DT_ROW_ADD \"db\", \"name\", \"Name3\", \"age\", 18, \"height\", 159\n        DT_ROW_ADD \"db\", \"name\", \"Name4\", \"age\", 33, \"height\", 180\n        DT_ROW_ADD \"db\", \"name\", \"Name5\", \"age\", 18, \"height\", 172\n\n        PRINTFORML 行数：{DT_ROW_LENGTH(\"db\")}\n\n        CALL PRINTL_ROW(0)\n        DT_ROW_SET \"db\", id, \"age\", 0, \"height\", 50\n        CALL PRINTL_ROW(0)\n\n        ONEINPUT\n\n    @PRINTL_ROW(index)\n        #DIM index\n        PRINTFORM 第{index+1}行 - 姓名：%DT_CELL_GETS(\"db\", index, \"name\")%\n        PRINTFORM 年龄：{DT_CELL_GET(\"db\", index, \"age\")}\n        PRINTFORML 身高：{DT_CELL_GET(\"db\", index, \"height\")}\n    ```\n    ```text\n    行数：5\n    第1行 - 姓名：Name1 年龄：11 身高：132\n    第1行 - 姓名：Name1 年龄：0 身高：50\n    ```",
    "sourcePath": "docs/Reference/DT_ROW.zh.md"
  },
  {
    "id": "DT_SELECT",
    "title": "DT_SELECT",
    "names": [
      "DT_SELECT"
    ],
    "signatures": [
      {
        "name": "DT_SELECT",
        "params": "`string`(, `string`, `string`, `ref` `int[]`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "从名为 dataTableName 的 DataTable 中选择满足 filterExpression 的行，将其 id 列的值按照 sortRule 的规则排序、依次代入 output 数组中。返回被选择的行的总数。",
    "body": "!!! info \"API\"\n\n    ```erb\n    int DT_SELECT dataTableName(, filterExpression, sortRule, output)\n    ```\n\n    从名为 `dataTableName` 的 `DataTable` 中选择满足 `filterExpression` 的行，将其 `id` 列的值按照 `sortRule` 的规则排序、依次代入 `output` 数组中。返回被选择的行的总数。\n\n    - 若省略 `filterExpression`，选择所有的行。\n    - 若省略 `sortRule`，不进行排序。\n    - 若未指定 `output` ，将 `id` 的值依次代入 `RESULT` 数组（从 `RESULT:1` 开始）。\n\n    请参考 [`C#` 的 `DataTable.Select`](https://learn.microsoft.com/zh-cn/dotnet/api/system.data.datatable.select?view=netframework-4.8#system-data-datatable-select(system-string-system-string)) 的说明。\n\n!!! warning \"注意\"\n\n    返回值可能会超过 `output` / `RESULT` 数组的大小。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIM idx, 10\n        #DIM count\n        #DIM i\n\n        DT_CREATE \"db\"\n        DT_COLUMN_ADD \"db\", \"name\"\n        DT_COLUMN_ADD \"db\", \"height\", \"int16\"\n        DT_COLUMN_ADD \"db\", \"age\", \"int16\"\n\n        DT_ROW_ADD \"db\", \"name\", \"Name1\", \"age\", 11, \"height\", 132\n        DT_ROW_ADD \"db\", \"name\", \"Name2\", \"age\", 21, \"height\", 164\n        DT_ROW_ADD \"db\", \"name\", \"Name3\", \"age\", 18, \"height\", 159\n        DT_ROW_ADD \"db\", \"name\", \"Name4\", \"age\", 33, \"height\", 180\n        DT_ROW_ADD \"db\", \"name\", \"Name5\", \"age\", 18, \"height\", 172\n\n        count = DT_SELECT(\"db\", \"age >= 18\", \"age ASC, height DESC\", idx)\n\n        PRINTL 18岁及以上的人：\n        FOR i, 0, count\n            CALL PRINTL_ROW(idx:i)\n        NEXT\n\n        ONEINPUT\n\n    @PRINTL_ROW(id)\n        #DIM id\n        PRINTFORM 姓名：%DT_CELL_GETS(\"db\", id, \"name\", 1)%\n        PRINTFORM 年龄：{DT_CELL_GET(\"db\", id, \"age\", 1)}\n        PRINTFORML 身高：{DT_CELL_GET(\"db\", id, \"height\", 1)}\n    ```\n    ```text\n    18岁及以上的人：\n    姓名：Name5 年龄：18 身高：172\n    姓名：Name3 年龄：18 身高：159\n    姓名：Name2 年龄：21 身高：164\n    姓名：Name4 年龄：33 身高：180\n    ```",
    "sourcePath": "docs/Reference/DT_SELECT.zh.md"
  },
  {
    "id": "DT_SERIALIZATION",
    "title": "DataTable 序列化相关函数",
    "names": [
      "DT_TOXML",
      "DT_FROMXML",
      "DT_SERIALIZATION"
    ],
    "signatures": [
      {
        "name": "DT_TOXML",
        "params": "`string`(, `ref` `string`)",
        "returns": "`string`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "DT_FROMXML",
        "params": "`string`, `string`, `string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "DataTable （数据库，基于 DataTable 类）与 XML互相转换的函数。",
    "body": "!!! info \"API\"\n\n    ```erb\n    1. string DT_TOXML, dataTableName(, schemaOutput)\n    2. int DT_FROMXML, dataTableName, schemaXml, dataXml\n    ```\n\n    `DataTable` （数据库，基于 [`DataTable`](https://learn.microsoft.com/zh-cn/dotnet/api/system.data.datatable?view=netframework-4.8) 类）与 `XML`互相转换的函数。\n\n    - `DT_TOXML`：为名为 `dataTableName` 的 `DataTable` 转换为 `XML`，格式相关信息的 `XML` 保存至 `schemaOutput`（若省略则保存至`RESULTS:1`）。返回数据 `XML`。\n    - `DT_FROMXML`：解析格式相关信息 `schemaXml` 与 数据 `dataXml`，覆盖名为 `dataTableName` 的 `DataTable`。若成功则返回 `1`，否则返回`0`。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIMS schema\n        #DIMS data\n\n        DT_CREATE \"db\"\n        DT_COLUMN_ADD \"db\", \"name\"\n        DT_COLUMN_ADD \"db\", \"height\", \"int16\"\n        DT_COLUMN_ADD \"db\", \"age\", \"int16\"\n\n        DT_ROW_ADD \"db\", \"name\", \"Name1\", \"age\", 11, \"height\", 132\n\n        data '= DT_TOXML(\"db\", schema)\n\n        DT_RELEASE \"db\"\n\n        DT_FROMXML \"db\", schema, data\n        PRINTFORML %DT_CELL_GETS(\"db\", 0, \"name\")%的年龄为{DT_CELL_GET(\"db\", 0, \"age\")}\n\n        ONEINPUT\n    ```\n    ```text\n    Name1的年龄为11\n    ```",
    "sourcePath": "docs/Reference/DT_SERIALIZATION.zh.md"
  },
  {
    "id": "Emuera/config_files",
    "sourcePath": "docs/Emuera/config_files.zh.md",
    "title": "配置设置的强制设定",
    "names": [],
    "signatures": [],
    "summary": "当Emuera检测到csv文件夹内存在名为fixed.config和/或default.config的文件时，将会读取这些文件。",
    "body": "# 配置设置的强制设定\n当Emuera检测到csv文件夹内存在名为`_fixed.config`和/或`_default.config`的文件时，将会读取这些文件。\n各个`.config`文件的格式与`emuera.config`相同。各项配置的具体含义请参见配置项目。\n\n各文件的优先级取决于Emuera读取配置文件的顺序。\nEmuera读取配置文件的顺序如下：\n\n\tcsv\\_default.config\n\temuera.config\n\tcsv\\_fixed.config\n\n按照此顺序，后读取的设置将覆盖先前的设置。也就是说，`_default.config`中的设置会被`emuera.config`覆盖，而`emuera.config`中的设置则会被`_fixed.config`覆盖。请注意，只有使用上述路径和文件名的文件才会被加载。\n也就是说，如果将`_fixed.config`或`_default.config`放在csv文件夹下的子文件夹中，或者使用缺少下划线的文件名如`default.config`等，这些文件都不会被读取。\n\n## `_fixed.config`\n在`_fixed.config`中设置的选项优先于`emuera.config`中的设置。\n此外，在`_fixed.config`中指定的项目将无法通过Emuera的设置对话框进行修改。\n请仅在某些特定选项对于期望的功能是必需的情况下使用`_fixed.config`。\n依赖Emuera换行位置的脚本需要将\"不在按钮中间换行\"选项设为\"YES\"。\n另外，如果需要使用`_Replace.csv`和`_Rename.csv`，则必须设置相关的选项。\n除此之外，如果使用`SETCOLOR`，可能需要固定背景色、文字颜色等。\n但是，如果连非必需的选项也在`_fixed.config`中设置，将会导致用户无法进行自定义。\n请尽量减少在`_fixed.config`中设置的项目数量。\n\n## `_default.config`\n如果有不是必须强制设定但推荐使用的选项，可以使用`_default.config`代替`_fixed.config`。\n当`emuera.config`不存在时，`_default.config`将作为初始设置使用。\n如果`emuera.config`存在，则以`emuera.config`中设置的选项为准，因此不会覆盖用户的设置。"
  },
  {
    "id": "Emuera/config#FPS",
    "pageId": "Emuera/config",
    "sourcePath": "docs/Emuera/config.zh.md",
    "localOnly": true,
    "title": "FPS",
    "names": [
      "FPS"
    ],
    "signatures": [],
    "summary": "是否接受鼠标输入。",
    "body": "### 使用鼠标\n\n是否接受鼠标输入。\n\n### 使用菜单\n\n是否显示菜单。\n如果设置为不显示，将无法通过菜单更改设置，需要修改`emuera.config`才能还原。\n\n### 使用调试命令\n\n是否在主控制台接受调试命令。默认为`NO`。\n无论此选项如何，都可以在调试控制台执行调试命令。\n\n### 允许运行多个窗口实例\n\n是否允许重复启动多个Emuera实例。\n\n### 使用键盘宏\n\n是否使用`F1～F12`的键盘宏。\n另外，使用包含`ONEINPUT`或`ONEINPUTS`指令的代码时，键盘宏可能无法正常工作，这是正常现象。\n\n### 开始自动保存\n\n是否在`BEGIN SHOP`指令的同时执行自动保存。此功能可在ERB脚本侧实质上禁用，因此即使设置了也可能实际上不会执行保存。\n\n### 将存档保存到sav文件夹\n\n设置是将保存数据放在exe文件所在目录下，还是创建sav文件夹并将保存数据放在其中。默认为`NO`。\n设置为`YES`时，如果不存在sav文件夹，会出现一个自动移动sav文件的对话框。\n回答`是`后，所有现有的`global.sav`和`save*.sav`文件都将移动到sav文件夹中。\n当从`YES`切换到`NO`等设置时，请手动移动sav文件。\n\n### 用英文输出配置文件的设置项目\n\nEM+EE的功能。默认为`NO`。只改变文件内容，不影响运行\n\n### 历史日志行数\n\n保存历史记录的最大行数。下限为`500`行。\n\n### 无限循环警告超时毫秒数\n\n如果`[WAIT](../Reference/WAIT.zh.md)`系列指令在此时间间隔内未执行，将显示警告对话框。\n设置为`0`时，此功能无效。\n如下所示的脚本虽然是无限循环，但由于中间插入了WAIT，所以不会触发警告。\n\n\t$LOOP\n\tWAIT\n\tGOTO LOOP\n\n即使右键单击或按ESC跳过消息，只要插入了`WAIT`就不会发出警告。\n\n### 每页显示的存档数\n\n在存档加载画面中显示的存档数量。下限为`20`（与eramaker相同），上限为`80`。\n\n### 关联的文本编辑器\n\n点击错误消息时，可以使用此处设置的文本编辑器打开对应的文件。\n\n### 命令行参数\n\n指定将文件传递给文本编辑器时附加的命令行参数。\n\n### 渲染API\n\n用于渲染的接口。\n\n- `WINAPI` - 使用`gdi32.dll`的TextOut函数进行渲染。（GDI渲染）\n\t- 1.700版本中新增的渲染方法，比其他方法渲染速度更快。（但在某些环境下可能比其他方法慢）\n- `GRAPHICS`（默认值） - 使用`Graphics.DrawString`函数进行渲染。（GDI+渲染）\n\t- 与旧的`GDI+を使う:YES`选项相同。\n\t- 由于GDI+的特点，即使是等宽字体也可能导致字符串宽度偏差。\n- `TEXTRENDERER` - 使用`TextRenderer.DrawText`函数进行渲染。（GDI渲染）\n\t- 与旧的`GDI+を使う:NO`选项相同。\n\n### （使用图像缓冲区）\n\n此选项在1.818版本中已被废弃。\n由于渲染处理的更改，不再需要图像缓冲区。\n\n### （渲染时使用GDI+）\n\n此选项在1.700版本中已被废弃。\n请使用`渲染接口`选项进行设置。\n\n每秒最多渲染多少次。数值越小运行越快。\n如果`最大跳帧数`较小，则即使减小每秒帧数也不会变快。\n\n它实际被用作\"非强制性渲染的最小间隔\"（`1000 / 每秒帧数` 毫秒）。\n进入等待用户输入的命令（`INPUT`系）时的渲染，以及 [`REDRAW`](../Reference/REDRAW.zh.md) 加上 `2` 的命令所进行的强制渲染，都不受此限制。\n对于单帧渲染耗时较长的画面（如动画循环等），实际渲染间隔会远大于该值，因此即使改变每秒帧数，观感也可能没有变化。\n\n### （最大跳帧数）\n\n此选项已被废弃。\n\n### PRINTC的每行项目数\n\n`PRINT_SHOPITEM`等系统执行`PRINTC`指令时，每隔多少次换行。 本家eramaker中为`3`。\n设置为`0`时，不根据`PRINTC`的数量进行换行。\n设置为`0`时，请同时将`按钮中途不换行`设为`YES`。\n这样，当超出窗口大小时会自动换行。\n\n### PRINTC项目的文字长度\n\n`PRINTC`整体左侧补全半角空格直到达到指定字符数。\n本家eramaker中为`25`。\nSHOP商品显示时使用此字符数+1。\neramaker中SHOP商品整理为26个字符。\n一行可排列的字符数约为`(窗口宽度) / (字体大小) * 2`，因此请确保`` (PRINTC字符数+1) * (PRINTC排列数量)`小于该值。\n\n### 按钮文本不换行\n\n按钮是指`[200] - 存档`等可以鼠标选择和点击的字符串。\n默认值为`NO`，这与eramaker显示方式相同。\n将此选项设为`YES`时，超出窗口边界的按钮整体将移到下一行。\n\n### Emuera界面语言\n\nEM+EE的功能。可以选择UI和错误消息等的语言。默认为`空字符串(日语)`，还包括英语和中文语言文件\n使用与Emuera同目录下的`lang`文件夹内的xml文件\n\n### 窗口宽度\n\n指定启动时窗口的宽度。\n不是整体尺寸，而是绘制区域的尺寸。\n\n### 窗口高度\n\n指定启动时窗口的高度。\n虽然包括绘制区域的尺寸，但也包括底部输入部分的高度。\n\n### 窗口高度可变\n\n是否可以在运行中更改窗口大小。\n\n### 启动时窗口最大化\n\n默认为`NO`。\n设置为`YES`时，Emuera将以最大化状态启动。\n\n### 固定启动时的窗口位置\n\n是否在运行中指定窗口位置。\n如果不指定，则`窗口位置X、Y`没有意义。\n\n### 窗口位置X\n\n固定窗口位置时的固定位置。\nX确定水平轴方向的位置。显示器左上角为`0,0`，向右X值增大。\n\n### 窗口位置Y\n\n固定窗口位置时的固定位置。\nY确定垂直轴方向的位置。显示器左上角为`0,0`，向下Y值增大。\n\n### 滚动行数\n\n指定鼠标滚轮滚动一次移动的行数。\n\n### 背景颜色\n\n背景色。\n\n### 文字颜色\n\n文字颜色。如果脚本中执行`SETCOLOR`指令，则以该指令为准。\n\n### 选中文本颜色\n\n鼠标选中按钮时的文字颜色。\n\n### 历史日志颜色\n\n后台日志显示中的文字颜色。如果脚本中执行`SETCOLOR`指令，则以该指令为准。\n\n### 字体名称\n\n指定字体。不能指定光栅字体。\n可以指定比例字体，但不推荐，因为会导致显示混乱。\nEM+EE的功能，现在可以从与Emuera同目录下的`font`文件夹及`ttf`、`otf`文件中选择\n\n### 字体大小\n\n以像素为单位指定文字大小（高度）。\n\n### 一行的高度\n\n以像素为单位指定单行高度。不能小于字体大小。\n与字体大小相同时似乎会导致显示混乱。\n建议设置为字体大小+1～2左右。\n推荐设置为`字体大小 = 18`, `单行高度 = 19`左右。\n\n### 无视文字的大小写\n\n这些选项是面向ERB创建者设计的。更改系统项目可能会导致ERB脚本不能按作者意图正常运行。\n\n是否忽略ERB中指令和变量的大小写差异。默认为`YES（忽略）`。\n\n### 使用 _Rename.csv\n\n是否使用`EraMakerEx`的`_Rename.csv`。默认为`NO（不使用）`。\n关于`_Rename.csv`的规格，请参考`EraMakerEx`的`Readme.txt`（Emuera中未包含）。\n`_Rename.csv`与`[[名字]]`记法的详细说明见教程的[Rename 宏](../tutorial/rename-macro.zh.md)。\n\n### 使用 _Replace.csv\n\n是否使用私家改造版1.52a-c中新增的`_Replace.csv`功能。\n\n### 搜索子文件夹\n\n是否读取CSV和ERB文件夹内子文件夹中的文件。默认为`NO`。\n设置为`YES`时，将读取`chara*.csv`和`*.ERB`子文件夹中的文件。\n除`chara*.csv`以外的csv文件不受此选项影响。\n读取顺序是文件夹内文件、文件夹优先，其他文件在后。\n如果启用了`按文件名排序读取顺序`选项，文件夹也将按名称排序。\n\n### 读取顺序以文件名排序\n\n是否按文件名顺序对文件读取顺序进行排序。默认为`NO`。\n有关与文件系统和读取顺序相关的问题，请参阅eramaker差异项中的相关内容。\n设置为`NO`时，读取顺序将是C#的`Directory.GetFiles`函数返回的顺序。\n`GetFiles`函数内部使用`Kernel32.dll`的`FindNextFile`函数，结果取决于文件系统。\n`Directory.GetFiles`函数的结果可能重现了eramaker的读取顺序，但这会因用户环境而导致脚本行为不同。\n设置为`YES`时，将在读取前按文件名对文件列表进行排序。\n请注意，排序结果可能与NTFS文件顺序不一致。\n例如，`_（下划线）`在NTFS中位于数字或字母之前，但在文件名排序中会出现在数字之后。\n\n### 允许覆盖系统函数\n\n是否允许使用用户定义函数覆盖表达式中可用的函数。\n默认为`YES（允许）`。\n\n### 系统函数被覆盖时发出警告\n\n是否显示用户定义函数覆盖表达式中可用函数的警告。\n默认为`YES（显示）`。\n如果`允许覆盖系统函数`选项为`YES`，则不管此项目设置如何都会显示警告。\n\n### 定义了多个同名的非事件函数发出警告\n\n在eramaker系统中，即使存在多个同名函数，也只有效第一个加载的，后续的会被忽略。\n这种规格虽有用处，但也会因用户环境不同而导致脚本行为不同。\n将此选项设为`YES（警告）`时，当存在多个同名函数时会发出警告。\n\n### 全角空格视为普通空格\n\n默认为`YES（包含）`，设为`NO（不包含）`后将无法使用全角空格作为空白字符。\n这意味着可以禁止在ERB中使用全角空格替代半角空格或制表符作为缩进等。\n\n### 程序的非Unicode的言\n\n对于`STRLENS`等依赖内部区域设置的处理，可以选择处理所用的区域设置。\n但是，UI等不会发生变化。默认为`日语(ja-JP)`。\n支持以下语言。\n・`日语（Shift-JIS，默认）`\n・`韩语（ko-KR）`\n・`简体中文（zh-CN）（未经测试）`\n・`繁体中文（zh-TW）（未经测试）`\n\n### 不展开FORM中的三联符号\n\neramaker的FORM语法中，当`///`或`+++`等符号连续出现三次时，会展开为`NAME:ASSI`或`CALLNAME:ASSI`等字符串。\n将此项设为`YES（不展开）`后，将不认可此功能，保持符号原样。\n默认为`NO（展开）`。\n\n### 存档以二进制的形式保存\n\n是否以二进制格式写入存档数据。默认为`NO（不保存）`。\n设置为`NO（不保存）`时，存档数据的字符编码与eramaker语法相同。\n以二进制格式保存可减小容量，反之亦然，更改设置时请注意。\n使用`#DIM SAVEDATA`定义的可保存角色型变量和多维字符串变量必须将此选项设为YES。\n\n### 以UTF-8保存存档数据\n\n是否以字符编码`UTF-8`写入存档数据。默认为`NO（不保存）`。\n设置为`NO（不保存）`时，存档数据的字符编码与eramaker相同为`SJIS`。\n当`以二进制格式保存存档数据`为`YES`时，此选项无效（强制使用`UTF-8`）\n\n### 压缩保存存档数据\n\nEM+EE的功能。压缩存档数据大小。只有在`以二进制格式保存存档数据`项目为`YES`时才可使用\n\n### 允许ONEINPUT系列指令中鼠标输入多个字符\n\n此项目不在配置界面显示，只能通过直接编辑`emuera.config`进行设置。\n默认为`NO（不允许）`。\n设置为`YES`时，对于`ONEINPUT`系列指令，鼠标输入多个字符值时不会截断为首字符。\n\n### 读取UTF-8(BOM无)编码的文件\n\nEM+EE的功能。设置为`YES`时可支持UTF-8(BOM无)文件\n\n### 不自动补全角色变量的参数\n\n默认为`NO`。使用角色变量如`CFLAG`等时，如输入`CFLAG:0`会自动补全为`CFLAG:TARGET:0`并执行，\n但当此选项为`YES`时不会补全，需要逐一标记\n\n### 禁止UPDATECHECK\n\nEM+EE的功能。设置为`YES`时，执行[`UPDATECHECK`](../Reference/UPDATECHECK.zh.md)时不执行处理，`RESULT`会被赋值为`4`\n\n### 使用ERD功能\n\nEM+EE的功能。设置为`NO`可禁用[ERD功能](../EMEE/EMEE_Summary.zh.md)\n\n### 将VARSIZE的维度指定与ERD功能对齐\n\nEM+EE的功能。ERD功能中维度从左至右为`1`, `2`, `3`，而`VARSIZE`中从左至右为`0`, `1`, `2`\n将此选项设为`YES`时，`VARSIZE`也会像ERD一样从左至右为`1`, `2`, `3`\n\n### 执行无法解释的行\n\n这些选项用于解决eramaker与Emuera运行方式不同、Emuera旧版本可运行的脚本无法运行等问题。\n如果没有问题，请不要更改默认设置。\n\n默认为`NO`，启动时如果解析失败的行存在，将在标题画面结束并显示错误。\n此选项可停止此行为，即使存在无法解析的行也能从标题继续前进。\n\n### 当CALLNAME为时以NAME的值代入\n\n默认为`NO`。\n设置为`YES`时，如果`chara*.csv`中的`CALLNAME`未设置或设置为空字符串，将被视为与`NAME`相同的字符串。\n这是为了重现eramaker在`CALLNAME`为空字符串时返回`NAME`的行为。\n不过，此选项也无法完全重现。\n例如，将eramaker中添加角色的存档数据在Emuera中读取时，可能会出现行为差异。\n\n### 将虚拟变量RAND的表现与eramaker一致\n\n默认为`NO`。\n设置为`YES`时，`RAND`的生成方式将与eramaker相同。\n这种方式具有即使参数为负值也能运行、不会返回`32767`以上值、当`X`超过`1000`左右时值的偏差变得不可忽视等特点。\n详情请参阅与eramaker的差异。\n\n### 函数以及参数的大小写敏感\n\n默认为`NO`。\neramaker对指令和变量不区分大小写，但对函数名和属性（性质）区分大小写。\n将此项设为`YES`并配合`忽略大小写差异:YES`可实现与eramaker相同的操作。\n\n### 允许调用事件函数\n\n默认为`NO`。\n设置为`YES`时，可通过`[CALL](../Reference/CALL.zh.md)`指令调用事件函数，与eramaker规格相同。\n\n### 回调至ver1739以前的非按钮换行\n\n默认为`NO`。\n设置为`YES`时，将重现Emuera1.739以前的`DRAWLINE`等规格。 这样可以使依赖Emuera1.739以前非按钮换行规格的脚本等正常运行。\n升级Emuera版本后如果显示错乱，将此配置设为`YES`可能解决问题。\n\n### （DRAWLINE始终在新行执行）\n\n此选项在1.806版本中已被废弃。\n现在已迁移到`重现ver1739以前的非按钮换行`选项。\n\n### 允许省略用户定义函数的所有参数\n\n默认为`NO`。\n设置为`YES`时，即使将ARG、ARGS、用户定义的私有变量之外的变量设置为函数参数，在调用时也可以忽略参数。\n可以重现Emuera1.807以前使用这些变量作为参数但省略参数时，不会发生赋值并维持调用前状态的特性。\n从Emuera1.807以前升级版本时，如果函数出现错误，将此配置设为`YES`可能解决问题。\n\n详见 [参数省略与兼容设置](function.zh.md#arg-omission)。\n\n### 允许用户定义函数的参数自动补全TOSTR命令\n\n默认为`NO`。\n设置为`YES`时，与Emuera1.807以前一样，在调用函数时向字符串参数传递数值时，会自动转换为字符串类型。\n从Emuera1.807以前升级版本时，如果函数出现错误，将此配置设为`YES`可能解决问题。\n在Emuera1.820(Emuera1819+v10)期间，此选项的效果存在反转的bug。\n\n### 使用SP角色\n\n默认为`NO`。\n此选项用于恢复1.816版本中删除的SP角色相关功能。\n从Emuera1.816以前升级版本时，如果出现错误，将此配置设为`YES`可能解决问题。\n\n### 与eramaker不兼容时发出警告\n\n显示与eramaker兼容性相关的警告\n\n### 读取脚本时显示报告\n\n是否在加载时显示总行数、函数数量等报告。\n不显示时，将显示`_replace.csv`中指定的加载中消息。\n\n### 检查ERD标识符与局部变量重复\n\nEM+EE的功能。引用[ERD功能](../EMEE/EMEE_Summary.md#csv-erd-erh)中定义的变量时，如果局部变量与标识符重复，可能会引用意外的数组\n将此设为`YES`后，启动时会警告标识符与局部变量的重复\n\n### 读取时解析参数\n\n是否在加载时解析指令的参数。\n加载时进行解析会使加载明显变慢，但执行会稍微变快。\n如果不是为了错误检查，建议设为`NO`以便更舒适地运行。\n- `始终不执行（NO）` - 不进行解析。\n- `仅在更新时执行（ONCE）` - 仅在csv或ERB自上次启动以来有更新时才解析。\n- `始终执行（YES）` - 进行解析。\n\n### 最低显示警告级别\n\n加载时显示的警告级别。低于指定值的警告不会显示。\n- `0` - 使用`==`代替`=`等不会特别引起问题的警告。\n- `1` - 在函数声明外使用`#PRI`等可忽略并继续执行的程度的问题。\n- `2` - 无法解析的行、不匹配的`IF～ENDIF`等运行时会出错的行。\n- `3` - 加载过程中发生的不可恢复错误。强制显示。\n\n### （加载时解析FORM字符串）\n\n此选项在1.800版本中已被废弃。\n\n### 忽略没有被调用的函数\n\n仅在加载时解析参数时有效。\n设置为`YES`时，对未被调用的函数不进行参数解析。\n\n### 找不到函数时的警告处理\n\n仅在加载时解析参数时有效。\n当`[CALL](../Reference/CALL.zh.md)`指令或`[JUMP](../Reference/JUMP.zh.md)`指令的目标函数不存在时是否发出警告。\n- `忽略（IGNORE）` - 不发出警告。\n- `稍后显示总数（LATER）` - 不发出警告，但稍后报告忽略的数量。\n- `每个文件仅显示一次（ONCE）` - 每个文件仅警告一次。\n- `显示（DISPLAY）` - 显示全部。\n\n需要注意的是，对于`CALLFORM`或`JUMPFORM`等情况不适用于此处理。\n\n### 函数没有被调用时的警告处理\n\n仅在加载时解析参数时有效。\n当定义了`@～～`但从未被调用时是否发出警告。\n格式与`函数未找到警告处理`相同。\n\n### （忽略指定文件中的警告）\n\n此功能已被删除\n\n### 启动时显示调试窗口\n\n调试相关选项仅在以调试模式启动Emuera时有效。\n有关调试模式的详细信息，请参阅调试模式的文章。\n\n在调试模式启动时自动显示调试窗口。\n\n### 调试窗口前置显示\n\n打开调试窗口时，默认前置显示。\n打开后可以通过调试窗口内的按钮切换。\n\n### 调试窗口宽度\n\n指定调试窗口的宽度。\n包括窗口边缘在内的整体尺寸。\n\n### 调试窗口高度\n\n指定调试窗口的高度。\n包括窗口边缘在内的整体尺寸。\n调试窗口与主窗口不同，打开后仍可自由调整大小。\n要使用设置对话框的`获取当前窗口大小`按钮，需要在打开调试窗口的状态下打开设置对话框。\n\n### 指定调试窗口位置\n\n是否指定打开调试窗口时的位置。\n如果不指定，则调试窗口位置`X、Y`没有意义。\n\n### 调试窗口位置X\n\n固定调试窗口位置时的固定位置。\nX确定水平轴方向的位置。显示器左上角为`(0, 0)`，向右X值增大。\n\n### 调试窗口位置Y\n\n固定调试窗口位置时的固定位置。\nY确定垂直轴方向的位置。显示器左上角为`(0, 0)`，向下Y值增大。\n要使用设置对话框的`获取当前窗口位置`按钮，需要在打开调试窗口的状态下打开设置对话框。\n\n### 复制显示文本到剪贴板\n\n所有功能均为EM+EE新增功能，从英语版Emuera-Anchor移植的功能\n\n设置为`YES`以启用剪贴板功能\n\n### 无视文本中的<>标签\n\n是否忽略HTML标签的选项\n\n### 将标签<>替换为以下文字\n\n将HTML标签替换为任意字符串\n\n### 只复制新行\n\n仅复制新`PRINT`的行\n\n### 画面清除的同时清除剪贴板与历史记录\n\n重启或返回标题时清除剪贴板和复制用缓冲区\n\n### 鼠标左键单击时\n\n左键单击时进行复制\n\n### 转动鼠标滚轮时\n\n鼠标滚轮单击时进行复制\n\n### 双击鼠标左键时\n\n双击时进行复制\n\n### WAIT时\n\n执行[`WAIT`](../Reference/WAIT.zh.md)时进行复制\n\n### INPUT时\n\n执行[`INPUT`](../Reference/INPUT.zh.md)时进行复制\n\n### 复制到剪贴板的行数\n\n功能触发时指定粘贴到剪贴板的行数\n\n### 总缓冲大小\n\n指定保存粘贴到剪贴板的文章的最大缓冲区大小\n\n### 滚动行数\n\n一次滚动操作中回溯到剪贴板的复制范围的行数\n\n### 剪贴板更新间隔(毫秒)\n\n指定剪贴板更新间隔\n\n### 使用RIKAICHAN\n\n所有功能均为EM+EE新增功能，是关于日语→英语弹出翻译功能的配置\n要启用功能，需在`RIKAICHAN文件路径`中指定适当的翻译语言文件（已随EmueraEM+EE附带）\n\n设置为`YES`以启用弹出词典\n\n### RIKAICHAN文件路径\n\n以相对路径指定用于弹出词典的语言文件\n\n### 弹出背景色\n\n更改弹出框的背景色\n\n### 弹出文字色\n\n更改弹出框的文字色\n\n### 高亮翻译中的词语\n\n用框高亮显示正在翻译的词语"
  },
  {
    "id": "Emuera/debug",
    "sourcePath": "docs/Emuera/debug.zh.md",
    "title": "调试模式",
    "names": [],
    "signatures": [],
    "summary": "调试模式是在ver 1.750中新增的模式。",
    "body": "# 调试模式\n调试模式是在ver 1.750中新增的模式。\n此功能与`使用调试命令`选项无关。\n\n## 以调试模式启动Emuera\n要以调试模式启动Emuera，需要在命令行参数中传入`-Debug`。\n\n传递命令行参数的简单方法是，\n右键点击`EmueraXXXX.exe`，选择`创建快捷方式`，\n右键点击创建的快捷方式，选择`属性`，\n在属性中`目标`字符串的末尾加上` -Debug`。\n（如果目标为`\"C:\\～～\\EmueraXXX.exe\"`这样被`\"\"`包围的情况，请在`\"`后面加上` -Debug`）\n双击快捷方式即可以调试模式启动。\n\n## 调试模式下的动作\n以调试模式启动时会自动创建名为`debug`的文件夹。\n后述的变量监视列表和调试控制台日志都会保存在`debug`文件夹中。\n\n调试模式时除了通常执行的行外，还会执行以`;#;`开头的行、`[IF_DEBUG]～[ENDIF]`之间的行。\n非调试模式时这些行会被当作注释处理，不执行。\n相反，调试模式时，`[IF_NDEBUG]～[ENDIF]`之间的行会被当作注释处理，不执行。\n\n\t\t;#;PRINTL 这一行仅在调试模式时执行。\n\t[IF_DEBUG]  `\n\t\tPRINTL 这一行仅在调试模式时执行。\n\t[ENDIF]\n\t[IF_NDEBUG]\n\t\tPRINTL 这一行仅在非调试模式时执行。\n\t[ENDIF]\n\n另外，有一些仅在调试模式下才有效的指令。\n`DEBUGPRINT`、`DEBUGPRINTFORM`、`DEBUGPRINTL`、`DEBUGPRINTFORML`指令具有与`[PRINT](../Reference/PRINT.zh.md)`指令相同的功能，但输出目的地是调试窗口。\n`ASSERT`指令在参数为0时产生错误。参数非0时什么都不做。\n`DEBUGCLEAR`指令清除调试窗口的所有文字。没有参数。\n这些指令在非调试模式时什么都不做。\n由于也不解析参数，即使`DEBUGPRINTFORM`格式错误，在非调试模式时也不会发生任何事情。\n这些指令只是被当作什么都不做的指令，而不是注释行，所以即使在`[SIF](../Reference/IF.zh.md)`指令后直接使用也是安全的。\n\n另外，变量`__FILE__`, `__LINE__`, `__FUNCTION__`仅在调试时返回有意义的值。\n非调试模式时返回0或空字符串。\n\n## 调试窗口\n调试模式时可以打开调试窗口\n请从菜单的调试中打开，或在控制台输入`@DEBUG`。\n另外，也可以在主控制台使用快捷键`Ctrl+D`打开调试窗口。\n根据配置选项，启动时调试窗口可能会自动打开。\n\n调试窗口尺寸可变。请根据用途调整尺寸。\n调试窗口的初始尺寸和初始位置可以从设置对话框的`调试`项更改。\n打开调试窗口状态下打开设置对话框，可以获得当前的尺寸和位置。\n\n调试窗口中显示的信息可以通过调试窗口内的标签切换。\n信息会在调试窗口获得焦点或切换标签等时候更新。\n另外，也可以通过主控制台的快捷键`Ctrl+R`更新信息，\n还可以使用`DEBUGCLEAR`指令清除所有文字。\n\n### 控制台\n调试用控制台。\n是`DEBUGPRINT`或`DEBUGPRINTFORM`等的输出目的地。\n另外，主控制台输出的信息中，错误和警告等也会输出到调试控制台。\n可以从最下方的文本框输入调试命令。\n与主控制台的调试命令不同，不需要在开头加上`@`。\n即使`使用调试命令`选项为NO，此功能也有效。\n另外，`MASTER`的名称也不会变成作弊。\n\n### 变量监视\n请点击写着`对象`的列附近下边。应该会进入编辑模式。\n在这里输入像`TALENT:MASTER:2`、`NAME:TARGET`这样的想了解值的变量名，就会在`值`项显示值。\n值获取过程中发生错误时，会显示错误内容。\n要删除对象时，请编辑对象使其成为空字符串。\n在变量监视更新时，该行会被删除。\n添加到变量监视的对象在关闭调试窗口时会被保存，在打开时被读取。\n如果想在其他时间进行保存/读取，请从菜单的文件进行保存/读取。\n\n勾选`锁定`列复选框后，该行的`值`被固定为实际值，之后调试窗口**每 200ms**（仅在游戏未执行中的安全时机）自动把该值写回变量——变量被脚本改动后，也会在数周期内被拉回固定值，便于隔离验证。\n表达式、函数、常量、只读变量等不可赋值的对象，勾选时会显示错误且不会锁定。\n锁定状态只在当前会话内有效，不会被保存；取消勾选后停止写回，恢复实时刷新。\n在游戏开始初期、读取存档之前等值尚未确定的时机，建议先不锁定，等值正常后再锁定。\n\n单击、双击`对象`单元格，或按 F2 键，可以编辑表达式。\n\n单击、双击`值`单元格也可以编辑，确认后执行`对象 = 输入值`的赋值。\n赋值与调试控制台走同一执行路径，仅可赋值变量（变量、数组元素等）有效。\n表达式、函数、常量或只读变量等无法赋值的对象，错误信息会显示在`值`单元格。\n游戏执行中与调试控制台一样不会执行赋值。\n\n`对象`不仅可以使用变量，还可以使用常量和表达式，但调用表达式函数时请注意。\n变量监视每次更新值时都会实际调用该表达式函数。\n如果被调用的表达式函数有改变其他变量等副作用，在变量监视更新时副作用会发生。\n\n### 堆栈跟踪\n是正在调用的函数的信息。\n最上面是当前函数，下面是调用当前函数的函数、调用该函数的函数，以此类推。"
  },
  {
    "id": "Emuera/debugCom",
    "sourcePath": "docs/Emuera/debugCom.zh.md",
    "title": "调试命令",
    "names": [],
    "signatures": [],
    "summary": "※默认情况下无法使用调试命令。",
    "body": "# 调试命令\n※默认情况下无法使用调试命令。\n如有需要，请在帮助的设置中勾选`使用调试命令`。\n\n**※此功能是调试模式尚未出现版本的简易功能。**\n**建议现版本调试使用调试模式启动。**\n\n在脚本执行中（游戏中），输入以`@`开头的字符串时会作为调试命令接收。\n是否区分大小写取决于`emuera.config`中的`忽略大小写差异`设置。\n\n调试命令使用与ERB相同的格式指定。\n例如，\n\n\t@MONEY = 10000\n\t@PRINTV FLAG:200\n\t@PRINTFORM %NAME:MASTER%的CFAG(1) = {CFLAG:MASTER:1}\n\t@ADDCHARA 1\n\n可以这样书写。\n另外，仅输入变量或表达式时，会输出它们的值\n（下面@后面的半角空格不是必需的）\n\n\t@ FLAG:200\n\t@ @\"%NAME:MASTER%的CFAG(1) = {CFLAG:MASTER:1}\"\n\n但是无法使用改变脚本流程的指令如`[IF](../Reference/IF.zh.md)`、`[CALL](../Reference/CALL.zh.md)`，以及要求输入的指令如`[INPUT](../Reference/INPUT.zh.md)`、`[WAIT](../Reference/WAIT.zh.md)`。\n\n还有一些ERB中没有的指令。\n\n\t@REBOOT\n\n重新启动并重新读取`emuera.config`、csv和erb文件。\n\n\t@OUTPUT\n\n将当前日志输出到`emuera.log`。如果已存在则会覆盖。\n这与`OUTPUTLOG`指令相同操作。\n\n\t@EXIT\n\n退出Emuera。与`[QUIT](../Reference/QUIT.zh.md)`指令相同操作。\n\n\t@CONFIG\n\n打开设置对话框。\n\n\t@DEBUG\n\n打开调试对话框。这仅在以调试模式启动时有效。\n\n除上述外，即执行普通ERB指令时，MASTER的姓名和称呼名会被强制改为`作弊`。\n这是因为调试命令也具有作弊的性质，为防止滥用而采取的措施。"
  }
];
