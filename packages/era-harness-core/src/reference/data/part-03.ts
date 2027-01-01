// 本文件由 scripts/build-reference.ts 生成，请勿手工修改。
//
// 数据来源：https://github.com/qirchen421/emuera.sk.doc  docs/Reference、docs/Emuera、docs/tutorial/*.zh.md
// 上游版本：ab05a9852c744b5632c2c25058ea6e11f9465b7d
// 许可：CC BY-NC 4.0（http://creativecommons.org/licenses/by-nc/4.0/）
//       与自有代码的 MITNC-1.1 分开管理，见 NOTICE-emuera-sk-doc.md
import type { ReferenceEntry } from '../types.js';

export const ENTRIES_PART_03: readonly ReferenceEntry[] = [
  {
    "id": "Emuera/differences_of_Emuera_and_eramaker",
    "sourcePath": "docs/Emuera/differences_of_Emuera_and_eramaker.zh.md",
    "title": "与eramaker的差异点",
    "names": [],
    "signatures": [],
    "summary": "在eramaker中，如果数组的最后一个元素不是0，加载时数据会被破坏。",
    "body": "# 与eramaker的差异点\n## Bug和不自然动作的修复\n### 数组最后一个元素无法使用\n在eramaker中，如果数组的最后一个元素不是0，加载时数据会被**破坏**。\nEmuera中不会出现这个问题。\n这个问题是由于eramaker中保存和加载机制不统一导致的，而Emuera统一使用了保存时的机制。\n因此，用eramaker保存并用Emuera加载不会出现问题，但用Emuera保存并用eramaker加载时会重现此问题。\n\n### 单目运算符`-`的异常\neramaker中存在`-100 < 0`为假等问题。\nEmuera中不会出现这个问题。\n\n### 文件最后一行无法读取\neramaker会忽略没有换行符的行。\n也就是说，无论是CSV还是ERB，文件的最后一行都会被忽略。\nEmuera不会重现这种行为。\n\n### 数组有多余元素时被忽略\n\n\tA:1:2 = 34\n\n上述表达式在eramaker中会将`34`赋值给`A:1`。\nEmuera会将其视为错误。\n\n### 数组调用时特定格式无法使用\neramaker中可以使用`A:0`或`A:(COUNT+1)`这样的变量用法。\n然而，对于二维数组变量，写成`ABL:0:2`或`TALENT:(COUNT+1):2`这样的格式时会出错。\n此外，在调用字符串变量时省略参数可能导致错误。\nEmuera不会出现这个问题。\n二维数组参数无论是常数还是表达式都不会出错，字符串变量的参数也可以省略。\n\n### CSV中异常数值当作整数处理\n\n\t0,罗塔,200\n\t0xFF,路由,200\n\n如果上述内容出现在`Item.csv`中，eramaker会将`0xFF`解释为`0`，并定义`TALENT:0`为路由。\nEmuera不会重现这种情况，而是报错并使此定义无效，`TALENT:0`将被定义为罗塔。\n\n### 不自然的记号能正常运行\n\n\tA:0:1:99999 +-RESULTS:0=@=+123|*?=Y\n\n上述表达式在eramaker中可以运行。\nEmuera会将其视为错误。\n\n## 其他与eramaker运行不同的地方\n[`SIF`](../Reference/IF.zh.md)后直接是空行或注释行等情况\n\n对于如下脚本：\n\tSIF 条件\n\t\t;注释\n\t\tPRINT hogehoge\n\neramaker总是执行[`PRINT`](../Reference/PRINT.zh.md)行。\n因为eramaker认为`SIF`的下一行是\";注释\"。\n\nEmuera与吉里吉里等一样，只在条件为真时执行`PRINT`行。\nEmuera将空行和注释行完全当作不存在，认为`SIF`的下一行是`PRINT hogehoge`。\n此外，eramaker中可以在`SIF`后放置[`IF`](../Reference/IF.zh.md)语句或REPEAT语句，但这通常会导致与作者意图不同的行为，因此Emuera限制了可以放在`SIF`后的内容。\n\n### 省略`IF`、`ELSEIF`等参数时的动作\neramaker中省略`IF`、`ELSEIF`或赋值语句的参数时，动作会不确定。\n不过，省略[`RETURN`](../Reference/RETURN.zh.md)参数时为`RETURN 0`。\nEmuera总是将省略的参数解释为`0`，因此`IF`以下永远不执行，但会被警告。\n\n### 函数名可使用的字符\neramaker中符号、全角字符等所有字符都可以使用。\nEmuera中也可以使用全角字符，但除了`_（下划线）`以外的符号不能使用。\n此外，Emuera不建议函数名以半角数字开头。\n以下脚本在eramaker中可以运行，但在Emuera中会报错。\n\n\tCALL \\.,)(][+-%*　@&$\n\n\t@\\.,)(][+-%*　@&$\n\tPRINTL 函数@\\.,)(][+-%*　@&$被调用。\n\tRETURN 0\n\nEmuera中，如果函数名包含\",\"或\"(\"，会被误认为是函数参数。\n另外，如果函数名包含\"@\"或运算符符号等，`LOCAL@函数名`这种调用方式就无法正常工作。\n包含\"{}\"或\"%\"时，`CALLFORM`调用会受阻。\n因此，Emuera与C#、吉里吉里等许多编程语言一样，禁止在函数名中使用符号。\n在ver 1.721中，这只是警告级别1，并不会立即错误终止，但可能会出现意外行为。\n另外，如果函数名以半角数字开头，则无法作为`表达式中可使用的函数`(in_expression_functions.zh.md)调用。\n因为在表达式中，会根据第一个字符判断是数字还是变量/函数。\n\n### `RAND`的规格\n\n\tA = RAND:X\n\n关于这一点，eramaker中当`X`为`0`时返回`0`。\n其他情况下，返回`(0～32767的随机数) % (X的绝对值)`。\n这种方式即使X为负值也能运行，不会返回`32767`以上的值，当`X`超过1000左右时值的偏差变得不可忽视。\n\nEmuera不会重现这些特性。\nEmuera返回`(0～18446744073709551615的随机数) % (X)`。\n当`X`为`0`或负值时，Emuera会产生错误。\n（基于官方说明中\"RAND:A返回的是0到A-1之间的整数\"的描述，为了保持返回值的一致性）\n此外，`X`的有效范围是`1～9223372036854775807`（64位有符号整数的正值范围）。\n只要X在100万亿以下，几乎不会有明显的偏差。\n\n### `WAIT`的规格\neramaker中执行[`WAIT`](../Reference/WAIT.zh.md)指令时不换行，按Enter键时才换行。\nEmuera中执行`WAIT`指令时如果光标在行中间则会换行，而在\"按Enter键\"、\"左键单击\"等操作时不换行。\n\n### `JUMP`的规格\neramaker中无法从通过[`CALL`](../Reference/CALL.zh.md)调用的函数中执行[`JUMP`](../Reference/JUMP.zh.md)。\nEmuera中即使是被`CALL`调用的函数也可以执行`JUMP`。\n在`JUMP`目标处执行[`RETURN`](../Reference/RETURN.zh.md)时，与从`JUMP`源函数返回时动作相同。\n\n**示例**\n\n\tCALL FOOBAR\n\n\t@FOO\n\tPRINTL 函数@FOO\n\tJUMP BAR\n\t@BAR\n\tPRINTL 函数@BAR\n\tRETURN 0\n\t@FOOBAR\n\tPRINTL 函数@FOOBAR\n\tCALL FOO\n\tPRINTW 返回到函数@FOOBAR\n\n**执行结果**\n**eramaker（错误）**\n\n\t试图从CALL调用的函数中执行JUMP函数\n\n**Emuera**\n\n\t函数@FOOBAR\n\t函数@FOO\n\t函数@BAR\n\t返回到函数@FOOBAR\n\n### CALLNAME的规格\neramaker中引用`CALLNAME`时，如果`CALLNAME`为空字符串，则返回`NAME`的值。\nEmuera中如果`CALLNAME`为空字符串则返回空字符串。\n\n为了弥补这个差异，Emuera提供了`当CALLNAME为空字符串时代入NAME`选项。\n当此选项为`YES`时，如果在`chara*.csv`中未设置`CALLNAME`或设置为空字符串，则当作与`NAME`相同字符串处理。\n不过，即使使用此选项也不能完全重现。\n例如，将eramaker中添加角色的存档数据在Emuera中读取时，可能会出现不同的行为。\n\n### `PRINTFORM`等`FORM`的展开\neramaker会重复展开直到没有可展开的内容为止。\n如果有自引用或循环引用，会导致程序冻结。\nEmuera只展开一次。\neramaker的展开大概是按以下方式进行的。\n\n\tstr = 要展开的字符串\n\twhile(str中包含{～～})\n\t\t展开最左边的{～～}\n\twhile(str中包含%～～%)\n\t\t展开最左边的%～～%\n\twhile(str中包含***)\n\t\t展开最左边的***\n\twhile(str中包含$$$)\n\t\t展开最左边的$$$\n\twhile(str中包含+++)\n\t\t展开最左边的+++\n\twhile(str中包含///)\n\t\t展开最左边的///\n\twhile(str中包含===)\n\t\t展开最左边的===\n\n因此，eramaker中可以做到以下事情。\n\n**示例**\n\n\tSTR:1 = S1%STR:2%3%4%\n\tSTR:2 = S2%STR:\n\tSTR:3 = S3%STR:\n\tSTR:4 = S4\n\tPRINTFORMSL STR:1\n\tPRINTFORML %STR:1%\n\tDRAWLINE\n\n**结果**\n\n\t;S1S2S3S4\n\t;S1S2S3S4\n\nEmuera不会重现这种情况。\n\n### EVENT函数的属性\neramaker中事件函数的调用如下进行。\n\n\tforeach(#PRI标注的函数)\n\t{\n\t\t函数调用\n\t\tif(#SINGLE且返回值为1)\n\t\t\tbreak;\n\t}\n\tforeach(既没有#PRI也没有#LATER标注的函数)\n\t{\n\t\t函数调用\n\t\tif(#SINGLE且返回值为1)\n\t\t\tbreak;\n\t}\n\tforeach(#LATER标注的函数)\n\t{\n\t\t函数调用\n\t\tif(#SINGLE且返回值为1)\n\t\t\tbreak;\n\t}\n\n同时标注了`#PRI`和`#LATER`的事件函数会被调用两次。\n`#SINGLE`仅在返回值为`1`时才中断后续函数调用。\n此外，`#SINGLE`引起的函数调用中断是按`#PRI`或`#LATER`组合分别进行的。\n从ver1.800（开发版包括1.756alpha018）开始，Emuera准确重现了这种行为。\n\n更早的Emuera中，事件函数的调用如下进行。\n根据`#PRI`、`#LATER`对函数列表排序\n\n\tforeach(所有函数)\n\t{\n\t\t函数调用\n\t\tif(#SINGLE且返回值为1)\n\t\t\tbreak;\n\t}\n\n同时标注`#PRI`和`#LATER`时，会当作两者都没标注一样处理。\n`#SINGLE`中断函数调用时，无论有无`#PRI`、`#LATER`，该事件函数的调用都会结束。\n\n顺便说一下，Emuera1.751b之前，`#SINGLE`会在返回值非0时中断后续函数调用。\n这在1.752中得到了修正，当前版本中与eramaker一样，只在返回值为1时中断后续函数调用。\n\n### `gamebase.csv`\"代码\"的读取方式\n当在[`gamebase.csv`](../eramaker/CSV_format.md#gamebasecsv)的代码中写入超出eramaker可处理数字范围`-2147483648～2147483647`的数值时，\neramaker会将csv中的值转换为十六进制，并取其后8位作为游戏代码。\n例如，`代码,08231000181818110`的情况下，游戏代码会变为`301712126`，变成eramaker可处理的范围。\n\nEmuera不会重现这种行为。\nver1.803以前的Emuera中，`代码,08231000181818110`的情况下，游戏代码会变为`0`。\nEmuera可以处理`-9223372036854775808～9223372036854775807`范围的数字，\n但`GAMEBASE_GAMECODE`与eramaker一样，只能处理`-2147483648～2147483647`范围的数字，超出范围时会变为`0`。\n\n此外，从ver1.804开始的Emuera中，`代码,08231000181818110`的情况下，游戏代码会按所写变为`8231000181818110`。\n（`GAMEBASE_GAMECODE`也已改为与其他变量同样处理范围的变量）\n这种情况下，如果像`代码,98231000181818110110`一样，数值超出Emuera可处理的范围，游戏代码会变为`0`。\n另外，从ver1.805开始的Emuera中，即使存档数据的游戏代码为`0`，也可以不受游戏端游戏代码的影响进行加载。\n\n### `abl.csv`等的读取方式\neramaker中可以为索引指定负值或非常大的值，如`99999:技巧`。\n不过，这里指定的编号会在[`PRINT_ABL`](../Reference/PRINT_STATUS.zh.md)等时使用，因此在`PRINT_ABL`时（在eramaker内部）会引用`ABL:99999`，导致错误。\n因此，实用上可用的值与`ABL`或`TALENT`的数组数量相同。\n在`item.csv`中，`SHOP`引用`ITEM`或`ITEMSALES`时也会出错。\nEmuera中无法指定`ABL`等数组范围外的值。\n这样的行会被忽略。\n作为替代，可以通过`VariableSize.csv`改变数组范围。\n\n### train.csv的读取方式\n基本上与其他csv文件相同，但略有不同。\neramaker中即使定义了`XXX,99999`，只要`@COM99999`被定义，就能正常执行。\n另一方面，如果像`YYY,-2`一样定义负值，虽然命令会显示，但选择后什么都不会发生。\n\nEmuera不会重现这种行为。\n可定义的范围为`VariableSize.csv`中指定的`TRAINNAME`大小，其他会被忽略。\n如果没有改变`TRAINNAME`的大小，则有效范围是`0～999`。\n\n### chara*.csv的读取方式\neramaker中，即使`号码`为0以下或1000以上，也能正常执行[`ADDCHARA`](../Reference/ADDCHARA.zh.md)。\nEmuera也是如此。\n\neramaker中，如`基础,0`一样，第三位值是必需的情况下省略该值时，会当作`0`处理。\n另外，如`素质,0,100`一样，第三位值不需要时指定值也会被忽略，变为`1`。\nEmuera不会重现这种行为。\n`基础,0`的话`MAXBASE:0`会变为`1`，`素质,0,100`的话`TALENT:0`会变为`100`。\n\n### 文件换行符\neramaker中，将`[CR][LF]`和`[LF]`当作换行符，但只有`[CR]`时不会被当作换行符，会出现各种错误行为。\nEmuera不会重现这种行为，只有`[CR]`时也视为换行。\n\n## 未修复的Bug和不自然行为\n### 文件读取顺序依赖于文件系统\neramaker basic中，多重定义的函数在被[`CALL`](../Reference/CALL.zh.md)调用时等，动作依赖于文件读取顺序。\n然而，由于eramaker的文件读取顺序依赖于文件系统，可能不会按预期运行。\nEmuera中也会重现这个问题。\n目前公开的许多脚本都假设文件系统是NTFS，如果文件系统是FAT则无法正常运行。\n\n### REPEAT-REND结束时COUNT递增\neramaker中，从[`REPEAT-REND`](../Reference/REPEAT.zh.md)退出时`COUNT`会+1。\n即使是用`BREAK`退出也会+1。\nEmuera会重现这种行为。\n`FOR-NEXT`结构中同样会对循环变量+1。\n请注意，这与一般编程语言的`for`结构和`break`语句动作不同。\n\n### NEXTCOM的动作\neramaker中`NEXTCOM`的初始值是-1，但`NEXTCOM`执行后被赋的值不是-1而是0。\n因此，除非ERB侧再次赋值，否则会一直重复`COM0`。\n另外，eramaker的官方说明中并未记载`NEXTCOM`的存在。\nEmuera也会重现这种行为。\n`NEXTCOM`功能仅为与eramaker兼容而重现，不推荐使用。\n对于不打算在eramaker中运行的代码，建议考虑使用`DOTRAIN`或`CALLTRAIN`指令。\n\n## 修改的功能\n### SP角色\neramaker中，csv中`CFLAG:0`被设置为非0的角色是SP角色。\n需要通过[`ADDCHARA`](../Reference/ADDCHARA.zh.md)注册，而不能用`ADDCHARA`注册，这有点难以理解。\n此外，无意中将`CFLAG:0`设置为非0，导致无法用`ADDCHARA`注册，这也是造成bug的原因之一。\n从ver 1.816开始，Emuera决定默认不支持此功能。\n`CFLAG:0`不再特殊处理，所有角色都可以通过`ADDCHARA`注册。\n虽然可以通过兼容性选项\"使用SP角色\"重现eramaker的动作，但不推荐将其用于除运行旧脚本以外的目的。\n\n<!--\n## 新增功能\n参考Emuera中新增的扩展语法\n-->"
  },
  {
    "id": "Emuera/ERH",
    "sourcePath": "docs/Emuera/ERH.zh.md",
    "title": "头文件",
    "names": [],
    "signatures": [],
    "summary": "在ERB文件夹中，除了扩展名为ERB的文件外，还可以放置扩展名为ERH的文件。",
    "body": "# 头文件\n在ERB文件夹中，除了扩展名为ERB的文件外，还可以放置扩展名为ERH的文件。\nERH文件中应写入需要在ERB之前处理的内容。\n具体来说，就是用`#DIM`和`#DIMS`定义全局变量和用`#DEFINE`定义宏。\n在头文件中不能写入`#DIM`、`#DIMS`和`#DEFINE`以外的行。\n\nEmuera会读取ERB文件夹中的所有`*.ERH`文件。\n处理顺序是`csv文件夹内的文件`→`*.ERH`→`*.ERB`，所以ERH的效果不会影响CSV文件夹内的内容。\n相反，`_rename.csv`的替换也会应用到`*.ERH`。\neramakerEX不会对`*.ERH`应用`_rename.csv`，因此使用ERH文件会失去与`eramakerEX`的兼容性。\n\n## 全局变量的声明\n※请同时参考用户定义的变量。\n\n头文件中可以声明新变量。\n这与在ERB中声明的私有变量不同，成为可以在ERB中所有地方引用的全局变量。\n与私有变量不同，没有`DYNAMIC`、`STATIC`的区别，也不能声明使用`REF`的引用型变量，但可以像平常一样声明使用`CONST`的常量。\n可声明的变量最多可定义三维数组。\n如果不指定元素数，将成为元素数为1的数组，可以像非数组变量一样使用。\n变量声明按如下方式使用`#DIM`或`#DIMS`进行。\n例如，`#DIM HOGE,1,2`会成为二维数组。\n\n\t<*.ERH>\n\t\t#DIM MY_INT\n\t\t#DIM MY_INT_ARRAY, 100\n\t\t#DIMS MY_STR\n\t\t#DIMS MY_STR_ARRAY, 100\n\n在ERH中按上述方式定义后，在ERB中可以如下使用变量：\n\n\t<*.ERB>\n\t\tMY_INT = 100\n\t\tMY_INT_ARRAY:10 = MY_INT_ARRAY:10 + 45\n\t\tMY_STR = 哎呀呀\n\t\tPRINTFORML {MY_INT_ARRAY:10} %MY_STR%\n\n`#DIM`变量声明的元素数指定除了数值外，也可以用常量表达式指定。\n但请注意，与`*.ERB`中的`#DIM`不同，宏不会展开。\n\n### `SAVEDATA` 关键字\n\n在变量声明时添加`SAVEDATA`关键字可以声明可保存的变量。\n但是，使用`SAVEDATA`关键字声明可保存的多维变量时，选项`以二进制格式保存存档数据`必须启用。\n\n\t<*.ERH>\n\t\t#DIM SAVEDATA MY_INT_ARRAY, 100\n\t\t#DIMS SAVEDATA MY_STR_ARRAY, 100\n\n这样声明后，`MY_INT_ARRAY`、`MY_STR_ARRAY`的内容会与`DAY`、`MONEY`等现有变量一样被保存和加载。\n换句话说，没有添加`SAVEDATA`关键字声明的变量不会被保存，加载时会被初始化。\n\n### `CHARADATA` 关键字\n在变量声明时添加`CHARADATA`关键字可以声明角色变量。\n`CHARADATA`可以与`SAVEDATA`关键字同时使用。\n\n\t<*.ERH>\n\t\t#DIM CHARADATA C_INT_ARRAY, 100\n\t\t#DIMS CHARADATA C_STR_ARRAY, 100\n\t\t#DIM CHARADATA SAVEDATA CS_INT_ARRAY, 100\n\n上面的例子中，`C_INT_ARRAY`、`C_STR_ARRAY`是角色变量，但不会被保存加载。\n`CS_INT_ARRAY`既是角色变量，也进行保存和加载。\n\n### `GLOBAL` 关键字\n在变量声明时添加`GLOBAL`关键字可以声明全局变量。\n`GLOBAL`可以与`SAVEDATA`关键字同时使用。\n\n\t<*.ERH>\n\t\t#DIM GLOBAL G_INT_ARRAY, 100\n\t\t#DIMS GLOBAL G_STR_ARRAY, 100\n\t\t#DIM GLOBAL SAVEDATA GS_INT_ARRAY, 100\n\n全局变量在通常的保存加载时既不会加载也不会初始化。\n由于这个特性，可以在不同的存档数据之间共享数据。\n当同时使用`GLOBAL`和`SAVEDATA`关键字时，将成为通过`SAVEGLOBAL`、`LOADGLOBAL`指令读写`global.sav`文件的变量。\n\n其他关于初始值、常量化等详细信息请参考用户定义的变量。\n\n## 宏的定义\n这里所说的宏是将ERB代码中的字符串替换为预先定义的另一字符串的功能。\n虽然名为宏，但与Emuera运行中`F1～F12键`可用的键盘宏无关。\n此功能参考了C或C++的`#define`。\n在ERH文件中定义宏后会应用于所有ERB文件内的代码。\n\n### 基本用法\n宏通常定义如下：\n\n\t<*.ERH>\n\t\t#DEFINE <替换源标识符> <替换后表达式>\n\n这样在ERB中<替换源标识符>会被替换为<替换后表达式>。例如，在.ERH中\n\n\t<*.ERH>\n\t\t#DEFINE FIVE 5\n\n预先定义后，.ERB中的FIVE字符串将被替换为5。例如\n\n\t<*.ERB>\n\t\tX = FIVE\n\n展开为\n\n\t(展开后)\n\t\tX = 5\n\n宏也可以添加行末注释。\n分号以后的部分会被忽略为注释。\n分号以后的部分不会包含在宏中，也不会被展开。\n\n\t<*.ERH>\n\t\t#DEFINE FIVE 5 ;注释\n\t<*.ERB>\n\t\tX = FIVE + FIVE\n\t(展开后)\n\t\tX = 5 + 5\n\n请注意宏的展开几乎是直接进行字符串替换。\n\n\t<*.ERH>\n\t\t#DEFINE SIX       1 + 5\n\t\t#DEFINE NINE      8 + 1\n\t<*.ERB>\n\t\tX = SIX * NINE\n\n你可能以为`X`会被赋值为`6*9`，也就是36，但实际上展开为\n\n\t(展开后)\n\t\tX = 1 + 5 * 8 + 1\n\n所以乘法优先，结果是`X = 42`。\n\n宏可以展开为`\"～～\"`等常量字符串，也可以是变量、函数、表达式。\n只要认为`#DEFINE`右侧的字符串直接展开，大致就能理解。\n\n\t<*.ERH>\n\t\t#DEFINE HOGE    \"霍格霍格\"\n\t\t#DEFINE PIYO    A\n\t\t#DEFINE FUGA    DA:10\n\t\t#DEFINE HOGERA    LOCAL + MY_FUNC(X, Y)\n\t<*.ERB>\n\t\tX = STRLEN(HOGE)\n\t\tY = PIYO + 5\n\t\tFUGA:20 += PIYO\n\t\tLOCAL = HOGERA\n\n\t\t@MY_FUNC(ARG, ARG:1)\n\t\t#FUNCTION\n\t\t\t～略～\n\t(展开后)\n\t\tX = STRLEN(\"霍格霍格\")\n\t\tY = A + 5\n\t\tDA:10:20 += A\n\t\tLOCAL = LOCAL + MY_FUNC(X, Y)\n\n\t\t@MY_FUNC(ARG, ARG:1)\n\t\t#FUNCTION\n\t\t\t～略～\n\n由于宏按字符串直接展开，替换后可以不是完整的表达式，而是运算符或表达式的一部分。\n但不推荐这样使用。\n若不小心使用，会严重损害代码的可读性。\n\n\t<*.ERH>\n\t\t#DEFINE PLUS     +\n\t\t#DEFINE FIVEPLUS   5 +\n\t<*.ERB>\n\t\tX = 1 PLUS 2\n\t\tY = FIVEPLUS 2\n\t(展开后)\n\t\tX = 1 + 2\n\t\tY = 5 + 2\n\n### 宏的多重展开\n可以定义包含宏的宏。这样的宏在ERB加载时会反复展开，直到无法再应用宏为止。\n\n\t<.ERH>\n\t\t#DEFINE FIVE_1 5\n\t\t#DEFINE FIVE_2 FIVE_1 + FIVE_1\n\t\t#DEFINE FIVE_3 FIVE_2 + FIVE_2\n\t<.ERB>\n\t\tX = FIVE_3\n\t(展开后)\n\t\tX = 5 + 5 + 5 + 5\n\n即使重复展开一定次数后宏仍然存在，Emuera会认为是自引用或循环引用宏而停止处理并报错。\n请注意不要创建如下自引用或循环引用的宏。\n\n\t<.ERH>\n\t\t#DEFINE HOGE HOGE\n\t\t#DEFINE PIYO FUGA + 1\n\t\t#DEFINE FUGA PIYO + 2\n\t<.ERB>\n\t;会出错\n\t\tX = HOGE\n\t\tY = PIYO\n\n### 预处理器\n可以根据宏是否定义来决定执行多行或分支。\n`[IF XXX]`行和`[ENDIF]`行之间的行只在`XXX`被`DEFINE`时执行。例如如下使用\n\n\t<*.ERB>\n\t\t[IF HOGE]\n\t\t\tPRINTL HOGE被定义了\n\t\t[ELSEIF PUYO]\n\t\t\tPRINTL HOGE未被定义\n\t\t\tPRINTL PUYO被定义了\n\t\t[ELSE]\n\t\t\tPRINTL HOGE和PUYO都未被定义\n\t\t[ENDIF]\n\n为此目的，也可以定义空宏（没有替换目标的宏）。\n\n\t<*.ERH>\n\t\t#DEFINE HOGE\n\n同样的用途，EM+EE也可以使用[`ISDEFINED`](../Reference/ISDEFINED.zh.md)\n\n### 宏的限制\n宏展开基本只在表达式中进行。\n\n\t<*.ERH>\n\t\t#DEFINE FIVE 5\n\t<*.ERB>\n\t\tPRINT FIVE\n\n只是打印`FIVE`字符。这与`PRINT X`只打印`X`字符而不打印`X`的值是一样的。\n\n宏的替换目标不能是赋值运算符，也不能包含赋值运算符的表达式。以下宏定义会报错。\n\n\t<*.ERH>\n\t;会出错\n\t\t#DEFINE HOGE =\n\t\t#DEFINE PUGE X = 1\n\n虽然说宏的替换目标可以是表达式的一部分，但括号对应必须在宏内部完成。以下宏定义会报错。\n\n\t<*.ERH>\n\t;会出错\n\t\t#DEFINE HOGE ( X +\n\t\t#DEFINE PUGE Y )\n\t<*.ERB>\n\t\tZ = HOGE PUGE\n\n宏的替换目标不能是指令。以下宏定义会报错。\n\n\t<*.ERH>\n\t\t#DEFINE MY_PRINTL   PRINTL\n\t<*.ERB>\n\t\tMY_PRINTL 这是PRINTL\n\t(展开后)\n\t\t;会出错\n\n如前所述，宏只应用于`*.ERB`，不应用于`*.csv`和`*.ERH`。\n此外，在`*.ERB`中，预处理器、属性名和行首符号也不应用宏。\n`[SKIPSTART]`等、`#DIM`或`#FUNCTION`等、`@EVENTFIRST`等的`@`部分，都不在替换范围内。\n例如即使`#DEFINE HOGE SKIPSTART`，`[HOGE]`也不会开始注释。\n但是，即使是以`#`开头的字符串，`#DIM`的变量名等也会被替换。\n例如以下代码\n\n\t<*.ERH>\n\t\t#DEFINE HOGE MY_INT\n\t\t#DEFINE FIVE 5\n\t<*.ERB>\n\t\t@FUNC\n\t\t#DIM HOGE, FIVE\n\t\tHOGE:0 = 10\n\t(展开后)\n\t\t@FUNC\n\t\t#DIM MY_INT, 5\n\t\tMY_INT:0 = 10\n\n会如此展开，所以能正常运行。"
  },
  {
    "id": "Emuera/expression",
    "sourcePath": "docs/Emuera/expression.zh.md",
    "title": "Emuera中新增的语法",
    "names": [],
    "signatures": [],
    "summary": "A = B ;将B赋值给A",
    "body": "# Emuera中新增的语法\n## 行末注释\n\n\tA = B ;将B赋值给A\n\n这样可以在行末插入注释\n不过，也有例外，如[`PRINT`](../Reference/PRINT.zh.md)指令那样参数为简单字符串的指令，不会被注释化，而是被评价为字符串的一部分\n\n\tPRINT foobar;霍格霍格\n\n这种情况下，会`PRINT` `foobar;霍格霍格`\n\n## 行连接\n\n\t{\n\t\tDIM CONST HOGE =\n\t\t\t1,2,3,4\n\t}\n\n这样写会被解释为`#DIM CONST HOGE = 1,2,3,4`\n`{`、`}`行不能有空白字符以外的其他字符\n换行符号的位置会补充半角空格\n也就是说不能在函数名·变量名中间分割行，\n分割`PRINT`等会导致显示字符串中包含换行时的半角空格\n在Emuera的语法解释中，行连接处理在注释解释之前进行\n也就是说\n\n\t{\n\t\t#DIM CONST HOGE =\n\t\t\t1,2,3,4 ;注释\n\t\t\t,5,6,7,8\n\t}\n\n会变成`#DIM CONST HOGE = 1,2,3,4 ;注释 ,5,6,7,8`，\n`,5,6,7,8`被视为行末注释的一部分而被忽略\n\n## 特殊注释行\n### `;!;`\n无论Emuera还是eramaker，以`;`开头的行都被视为注释行，但Emuera将`;!;`开头的行视为有效行而非注释。\n在eramaker中不想执行的语句可以这样写。\n例如，在`@SHOWSHOP`中加入以下脚本可以禁止在Emuera中运行。\n\n\t;!;PRINTW 此脚本无法在Emuera中运行\n\t;!;QUIT\n\n另外，与`[SKIPSTART]`和`[SKIPEND]`一起使用时，可以像以下脚本一样禁止在Emuera以外运行。\n请在不想在Emuera以外执行的语句中使用。\n\n\t;!;[SKIPSTART]\n\tPRINTW 此脚本无法在Emuera以外运行\n\tQUIT\n\t;!;[SKIPEND]\n\n### `;#;`\n以`;#;`开头的行只在调试模式时执行。\n非调试模式时被视为注释行不执行。\n但是，`DEBUG`系列指令原本在非调试模式时就被忽略，所以不需要在行首添加`;#;`。\n同样，调试变量在非调试模式时也为空字符串或0，不用担心出错。\n关于调试模式请参考这里。\n\n## 角色数组\neramaker中可能只为角色创建准备了100个数组。\n因此，即使在`chara3.csv`和`chara03.csv`和`chara3B.csv`中分别定义不同的角色，也只有一个生效。\nEmuera中只要内存允许，可以定义任意多个角色。\n另外，只要是符合`chara*.csv`的，`chara101.csv`、`charaABC.csv`等任何文件都会读取。\n角色注册编号 (NO) 重复，在使用[`ADDCHARA`](../Reference/ADDCHARA.zh.md)或`ADDSPCHARA`时有多个候选时，只有先读取的那个生效。\n\n## 整数类型的值范围\neramaker中可处理的整数是32位有符号整数，即`-2147483648～2147483647`范围。\nEmuera中与吉里吉里一样，处理64位有符号整数，`-9223372036854775808～9223372036854775807`范围的值。\n\n## 数组变量批量赋值\n\n\tA:10 = 1,2,3\n\tDA:0:0 = 1,2,3\n\n像上面这样写时，分别将`1`,`2`,`3`赋值给`A:10`～`A:12`\n像下面这样的多维数组中，分别将`1`,`2`,`3`赋值给`DA:0:0`～`DA:0:2`\n不会在`DA:0:0`～`DA:0:99`之后赋值给`DA:1:0`，而是数组越界引用错误\n不过，复合赋值运算不能使用（不能写`A += 1,2,3`等）。\n另外，对字符串型数组变量赋值使用批量赋值时，必须使用[字符串表达式赋值](#_9)\n\n\t;STR:20被赋值为\"草莓,蜜瓜,蓝色夏威夷\"这样的字符串\n\tSTR:20 = 草莓,蜜瓜,蓝色夏威夷\n\t;分别将\"草莓\"\"蜜瓜\"\"蓝色夏威夷\"赋值给STR:20～STR22\n\tSTR:20 '= \"草莓\", \"蜜瓜\", \"蓝色夏威夷\"\n\n## 使用FORM语法对字符串变量赋值\n对字符串变量赋值时，可以使用与[`PRINTFORM`](../Reference/PRINT.zh.md)相同的形式指定要赋值的字符串。\n\n\tSAVESTR:0 = %RESULTS%\n\n这句中可以将`RESULTS`的内容赋值给`SAVESTR:0`。\n同一语句在eramaker中会将字符串`%RESULTS%`本身赋值给`SAVESTR:0`。\n在Emuera中想将字符串`%RESULTS%`本身赋值时，请如下书写。\n\n\tSAVESTR:0 = \\%RESULT\\%\n\n`\\`符号后面的字符不会被当作系统符号处理。\n想在字符串中包含`\\`符号本身时，请写成`\\\\`\n虽然不太常见，但想让eramaker和Emuera有相同动作时，需要如下书写。\n\n\t;!;SAVESTR:0 = \\%RESULT\\%\n\t;!;[SKIPSTART]\n\tSAVESTR:0 = %RESULTS%\n\t;!;[SKIPEND]\n\n## 使用字符串表达式对字符串变量赋值\n从ver1813开始的Emuera中，新增了可以用赋值运算符`'=`和字符串表达式对字符串变量赋值的功能。\n\n\t;\"STR = あいう\"与之相同\n\tSTR '= \"あいう\"\n\t;\"STR = %TSTR:0%いろは\"与之相同\n\tSTR '= TSTR:0 + \"いろは\"\n\n## 用字符串指定数组变量元素 { #string-array-element }\n以下变量，可以用`*.csv`中定义的字符串作为参数调用。\n关于Emuera新增变量的详细信息，请参阅Emuera新增的扩展语法 - 常量·变量。\n\n\tITEM (item.csv)\n\tITEMSALES (item.csv)\n\tLOSEBASE (base.csv)\n\tBASE (base.csv)\n\tMAXBASE (base.csv)\n\tABL (abl.csv)\n\tTALENT (talent.csv)\n\tEXP (exp.csv)\n\tMARK (mark.csv)\n\tRELATION (chara*.csv)\n\tUP (palam.csv)\n\tDOWN (palam.csv)\n\tPALAM (palam.csv)\n\tJUEL (palam.csv)\n\tGOTJUEL (palam.csv)\n\tSTAIN (stain.csv)\n\tSOURCE (source.csv)\n\tEX (ex.csv)\n\tNOWEX (ex.csv)\n\tTEQUIP (tequip.csv)\n\tEQUIP (equip.csv)\n\tFLAG (flag.csv)\n\tTFLAG (tflag.csv)\n\tCFLAG (cflag.csv)\n\tSTR (strname.csv)\n\tSAVESTR (savestr.csv)\n\t以下是Emuera新增的变量\n\tITEMPRICE (item.csv)\n\tDOWNBASE (base.csv)\n\tCUP (palam.csv)\n\tCDOWN (palam.csv)\n\tTCVAR (tcvar.csv)\n\tTSTR (tstr.csv)\n\tCSTR (cstr.csv)\n\tCDFLAG (cdflag1.csv, cdflag2.csv)\n\tGLOBAL (global.csv)\n\tGLOBALS (globals.csv)\n\n例如，如果`abl.csv`中有`2,技巧`这样的定义，则以下4行含义相同。\n\n\tABL:技巧 += 1\n\tABL:2 += 1\n\tABL:\"技巧\" += 1\n\tABL:(ABLNAME:2) += 1\n\n`RELATION`可以用`NAME`或`CALLNAME`指定。\n同名有多个定义时，优先调用先定义的。\n例如，如果`abl.csv`中有`2,技巧`和`4,技巧`，且`2,技巧`在前面的行中定义，则`ABL:技巧`等同于`ABL:2`。\n字符串也可以是表达式或变量。这种情况下请如下添加()。\n\n\tABL:(RESULTS:0) = ABL:(RESULTS:0) + 1\n\n省略`()`时，可能存在物品名与变量名相同的情况。这种情况下优先使用变量。\n例如，即使`abl.csv`中有`0,罗塔`这样的定义，\n\n\t@HOGE\n\t#DIM 罗塔, 0\n\t罗塔 = 1\n\tPRINTFORML {ABL:罗塔}\n\n这种情况下，会被解释为1号`ABL`而不是0号`ABL`。\n同样，如果物品名是数值，则优先按数值解释。\n例如，如果`abl.csv`中有`0,10`这样的定义，引用`ABL:10`时不会被解释为0号`ABL`而是10号`ABL`。\n这也可以在`chara*.csv`的定义中使用。\n例如，如果`abl.csv`中有`2,技巧`这样的定义，则以下2行含义相同。\n\n\t能力,2,2\n\t能力,技巧,2\n\n不过，不能用于相性(`RELATION`)。\n因为在读取`chara*.csv`阶段，系统还未掌握`chara`的姓名与`NO`的对应关系。\n\n## 格式化字符串（FORM语法）扩展\n在[`PRINTFORM`](../Reference/PRINT.zh.md)等使用的格式化字符串中，可以为`{}`、`%%`指定显示位数（字符数）。\n指定格式为`{变量·表达式等,显示位数, 对齐(LEFT or RIGHT)}`、`%变量、字符串表达式等, 显示位数, 对齐(LEFT or RIGHT)%`。\n字符数按全角字符算2字符计算。\n不足显示位数（字符数）的部分会补充半角空格。\n通常为右对齐，指定关键词`LEFT`则为左对齐。\n指定的显示位数小于原始位数时，按原样显示。\n\n**示例**\n\n\tA = 123456\n\tSTR:0 = あいう\n\tPRINTFORML [{A}]\n\tPRINTFORML [{A,10}]\n\tPRINTFORML [{A,10,LEFT}]\n\tPRINTFORML [%STR:0%]\n\tPRINTFORML [%STR:0,10%]\n\tPRINTFORML [%STR:0,10,LEFT%]\n\tPRINTFORML [{A,2}]\n\tPRINTFORML [%STR:0,2%]\n\n**结果**\n\n\t[123456]\n\t[  123456]\n\t[123456  ]\n\t[あいう]\n\t[  あいう]\n\t[あいう  ]\n\t[123456]\n\t[あいう]\n\n> **Skia 变体注记（Skiav19+）**：以上是原版 Emuera 的规则。Skia 变体自 Skiav19（FRM-1）起对 `{}` 与 `%…%` 做双定界符通用化：两者都接受任意表达式（整数／浮点／字符串），按表达式静态类型分派格式化器；新写代码首选 `{}`（第一标准），`%…%` 仅作兼容兜底。原版 Emuera 仍是 `{}` 只收整数、`%%` 只收字符串。详见 [FORM 语法](../tutorial/form-syntax.zh.md)。\n\n## 在字符串表达式中使用格式化字符串（`FORM`语法）\n在`PRINTS`或用户定义的表达式函数参数等字符串表达式中使用`FORM`语法时会出错。\n因此，在字符串表达式中使用格式化字符串时，与在字符串表达式中使用定字符串时使用`\"～\"`一样，\n使用`@\"～\"`。另外，如果`@\"～\"`中的字符串仅为`\\@～\\@`的三元运算子记述，则可以省略`@\"～\"`直接写成`\\@～\\@`。\n\n**正确示例**\n\n\t;赋值使用FORM语法\n\tSTR:0 = あいう\n\t;加法使用字符串表达式\n\tRESULTS += STR:0\n\t;字符串表达式中使用定字符串示例\n\tRESULTS += \"えお\"\n\t;字符串表达式中使用FORM语法示例\n\tPRINTS @\"%RESULTS%かきくけこ\"\n\n\t;以下4行都相同\n\tPRINTS STR:0 + \"！\"\n\tPRINTFORM %STR:0%！\n\tPRINTS @\"%STR:0%！\"\n\tPRINTFORM %STR:0 + \"！\"%\n\n**错误示例**\n\n\t;内容为\"RESULTS\"\n\tSTR:0 = RESULTS\n\t;出错\n\tRESULTS += えお\n\t;出错\n\tRESULTS += %STR:0%\n\t;显示\"@\"和\"\"\n\tPRINTFORM @\"%RESULTS%かきくけこ\"\n\n## `INPUTS`系列中使用宏语法\n在[`INPUTS`](../Reference/INPUT.zh.md)及类似输入接收指令中，可以使用宏表达式。\n关于宏的语法，请参考使用方法中的宏项。\n如果不使用宏语法，单纯将`()`作为字符串使用时，请使用`\\`转义。"
  },
  {
    "id": "Emuera/function#CALLTRAINEND",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "@CALLTRAINEND",
    "names": [
      "@CALLTRAINEND"
    ],
    "signatures": [],
    "summary": "CALLTRAIN自动执行结束后，系统内部自动调用的函数。",
    "body": "`CALLTRAIN`自动执行结束后，系统内部自动调用的函数。\n请注意，这不是事件函数，因此不能多重定义。\n\n### 格式\n\n<!--※1.54u到1.60版本间规格不同！※  -->\n\n**函数侧**\n\n　　　@(函数名),(参数1),{(参数2)....}\n　　　参数为数值时使用ARG(:0,1,2...)，为字符串时使用ARGS(:0,1,2...)\n　　　在函数中使用#DIM、#DIMS定义的私有变量也可以作为参数\n\n**调用侧**\n\n　　　CALL (函数名),(参数1),{(参数2)....}\n\n数值可以使用数值表达式或字符串表达式。\n将字符串字面量（常量）作为参数时，请用`\"\"`括起来。\n将格式化字符串字面量作为参数时，请写成`@\"～～\"`。\n除了[`CALL`](../Reference/CALL.zh.md)外，[`JUMP`](../Reference/JUMP.zh.md)、CALLFORM、TRYCALL等也可以使用相同格式。\n函数侧可以指定任意多个参数。\n截至ver1.808，函数侧和调用侧类型不同时，无论从数值到字符串还是从字符串到数值，都会出错而不是转换。\n如果想像ver1.807以前一样在字符串型参数中传递数值进行调用，请更改配置设置或使用`TOSTR`函数。\n参数可以省略。省略时，数值型参数为0，字符串型参数为空字符串（未设置初始值的情况下）。\n被调用的函数侧可以通过`ARG`和`ARGS`引用传递的值\n基本上是值传递，因此请注意修改`ARG`内容不会改变传递的原始变量等的值。\n也可以将`ARG`、`ARGS`或函数中使用`#DIM`、`#DIMS`定义的私有变量以外的变量（`A`或`STR`）作为参数，但有几个限制。\n截至ver1.808，使用这些变量时无法设置初始值，也不能省略参数。\n\n\t;定义\n\t@FOOBAR, ARG:0, ARGS:0\n\t\t～～\n\t@HOGEHOGE, ARG:0, ARG:1, ARG:2\n\t\t～～\n\t;调用\n\t;用变量指定\n\t\tCALL FOOBAR, X , STR:0\n\t;用常量指定\n\t\tCALL FOOBAR, 123 , \"あいう\"\n\t;用格式化字符串指定\n\t\tCALL FOOBAR, 123 , @\"[{COUNT}] あいう\"\n\t;用表达式指定\n\t\tCALL FOOBAR, X + 10, \"あいう\" * 10\n\t;省略参数-全部\n\t\tCALL FOOBAR\n\t;省略参数-第1参数\n\t\tCALL FOOBAR, , \"あいう\"\n\t;省略参数-第2参数\n\t\tCALL FOOBAR, 123\n\n**<会出错的例子>**\n\n\t;错误(参数过多)\n\t\tCALL FOOBAR, X , STR:0, Y\n\t;错误(参数类型不同-尝试将字符串赋值给数值型第1参数)\n\t\tCALL FOOBAR, \"あいう\", \"かきく\"\n\t;错误(参数类型不同-尝试将数值赋值给字符串型第2参数)\n\t\tCALL FOOBAR, 123 , 456\n\n**<虽然可以运行但不推荐的例子>**\n\n\t;虽然可以不用ARG、ARGS作为赋值目标，但通常建议使用ARG\n\t@FOOBAR, X, Y\n\t;可以将赋值目标设为可变的，但可读性会降低。\n\t@FOOBAR, ARG:X, ARG:Y\n\t;可读性会降低。\n\t@FOOBAR, ARG:0, ARG:(ARG:0)\n\n### 参数初始值\n\n可以为函数参数设置初始值。\n设置初始值时，函数侧如下所示。\n\n\t@(函数名),(参数1 = 初始值1),{(参数2 = 初始值2)....}\n\t参数为数值时使用ARG(:0,1,2...)，为字符串时使用ARGS(:0,1,2...)，\n\t或函数中使用#DIM、#DIMS定义的私有变量\n\t指定其他参数时无法设置初始值。\n\n可指定的初始值仅限常量和常字符串，不能指定变量。\n另外，字符串初始值请用`\"\"`括起来。\n设置初始值且调用侧省略参数时，会赋值为设置的初始值。\n不省略参数调用函数时，与平常一样，`ARG`和`ARGS`会接收到传递的值。\n\n\t;设置初始值（部分省略也可以）\n\t@FUNCTION, ARGS:0 = \"かきく\", ARG:0 = 111, ARG:1, ARG:2 = 200\n\t\t～～\n\n\t;错误(初始值仅限常量和常字符串)\n\t@FOOBAR, ARG:0 = MASTER, ARG:1 = TARGET\n\t;对 ARG、ARGS、#DIM/#DIMS 私有变量以外的参数设置初始值会触发解析错误（ArgCanOnlyPrivVar）。\n\t;初始值请设置在 ARG/ARGS/私有变量上。\n\t@FOOBAR, X = 5, Y = 4\n\n### 参数省略与兼容设置\n\n能否省略参数由**形参类型**决定。`ALLOW ARGUMENTS OMISSION FOR USER FUNCTIONS`（允许省略用户定义函数的所有参数）只影响其中**除 ARG/ARGS/私有变量以外**（全局变量）的形参。\n\n| 形参 | 可省略 | 省略时的值 | 是否受配置影响 |\n|---|---|---|---|\n| `ARG`／`ARGS`／`ARGF`、`#DIM`/`#DIMS` 私有变量（有初始值） | 可 | 初始值 | 否 |\n| 同上（无初始值） | 可 | 数值 `0`／实数 `0.0`／字符串 `\"\"` | 否 |\n| 全局变量（`A`、`STR` 等）且无初始值 | `NO`：不可（`CanNotOmitArg`）／`YES`：可 | `YES` 时不赋值，维持调用前的值（1.807 以前行为） | **是** |\n| 非 `OUT` 的 `REF` 形参 | 不可（`CanNotOmitRefArg`） | — | 否 |\n| `OUT` 的 `REF` 形参 | 可 | 空引用 | 否 |\n\n- 配置名虽叫「所有参数」，实际只影响**全局变量形参（无初始值）**；`ARG`/`ARGS`/私有变量的省略在 `NO` 下也始终合法。\n- 判定由现行 fork 的 `ErbLoader.cs` 的 `canDef` 分支（`ARG`/`ARGS`/`ARGF`/私有变量补 `0`/`0.0`/`\"\"`）与 `Process.CalledFunction.cs` 的 `ConvertArg`（`func.Def[i]` 为 `null` 且配置 `NO` 时报 `CanNotOmitArg`）完成。\n- 初始值只能设置在 `ARG`/`ARGS`/私有变量上；给全局变量形参写初始值会触发 `ArgCanOnlyPrivVar` 解析错误。\n\n```\n@F(ARGS:0 = \"x\", ARG:1)   ; 省略第 2 参时 ARG:1 = 0\n@G(FLAG:0)                ; 配置 NO 时不能省略 FLAG:0\n```\n\n### 参数引用传递\n\n从ver1.810开始，通过在形参中使用引用型变量可以实现参数的引用传递。\n引用型变量的定义方法请参考[引用型变量](user_defined_variables.md#_6)章节。\n\n**<xxx.ERB>**\n\n\t@SYSTEM_TITLE\n\tA = 0\n\tCALL TEST(A)\n\tB = 1\n\tCALL TEST(B)\n\tPRINTFORML A == {A}\n\tPRINTFORML B == {B}\n\tWAIT\n\n\t@TEST(HOGE)\n\t#DIM REF HOGE\n\tHOGE = 100\n\tRETURN\n\n**<执行结果>**\n\n\tA == 100\n\tB == 100\n\n在上面的例子中，函数`@TEST`的形参使用了引用型变量。\n第一次调用`@TEST`时，`HOGE`会引用实参`A`。\n在函数`@TEST`中执行`HOGE = 100`时，引用的目标变量`A`被赋值为`100`，所以第一次`PRINTFORML`的结果是`100`。\n同样，第二次调用`@TEST`时，变量`B`被赋值为`100`，第二次`PRINTFORML`的结果也是`100`。"
  },
  {
    "id": "Emuera/function#DEFINE",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "#DEFINE",
    "names": [
      "#DEFINE"
    ],
    "signatures": [],
    "summary": "DEFINE宏声明。在ERH中使用时，可以将全ERB代码中的字符串替换为预先定义的另一字符串。",
    "body": "DEFINE宏声明。在ERH中使用时，可以将全ERB代码中的字符串替换为预先定义的另一字符串。\n详情请参考头文件（ERH）。"
  },
  {
    "id": "Emuera/function#DIM",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "#DIM",
    "names": [
      "#DIM"
    ],
    "signatures": [],
    "summary": "用户定义变量声明。在ERB中的特定函数内使用，可以定义仅在该函数内使用的数值型变量。",
    "body": "用户定义变量声明。在ERB中的特定函数内使用，可以定义仅在该函数内使用的数值型变量。\n详情请参考用户定义的变量。\n另外，在ERH中使用时，可以定义所有函数间共享值的数值型变量。\n详情请参考头文件（ERH）。"
  },
  {
    "id": "Emuera/function#DIMS",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "#DIMS",
    "names": [
      "#DIMS"
    ],
    "signatures": [],
    "summary": "用户定义变量声明。在ERB中的特定函数内使用，可以定义仅在该函数内使用的字符串型变量。",
    "body": "用户定义变量声明。在ERB中的特定函数内使用，可以定义仅在该函数内使用的字符串型变量。\n详情请参考用户定义的变量。 另外，在ERH中使用时，可以定义所有函数间共享值的字符串型变量。\n详情请参考头文件（ERH）。"
  },
  {
    "id": "Emuera/function#ELSE",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "[IF XXX]～[ELSEIF XXX]～[ELSE]～[ENDIF]",
    "names": [
      "[ELSE]",
      "[ENDIF]"
    ],
    "signatures": [],
    "summary": "可以根据名称XXX的宏是否定义来决定执行多行或分支。",
    "body": "可以根据名称`XXX`的宏是否定义来决定执行多行或分支。\n详情请参考头文件（ERH）。"
  },
  {
    "id": "Emuera/function#EVENTLOAD",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "@EVENTLOAD",
    "names": [
      "@EVENTLOAD"
    ],
    "signatures": [],
    "summary": "数据加载完成后立即调用。",
    "body": "数据加载完成后立即调用。\n由于是事件函数，可以定义多个。\n如果没有定义`@EVENTLOAD`，则会转移到`@SHOW_SHOP`（与eramaker相同动作）"
  },
  {
    "id": "Emuera/function#FUNCTION",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "#FUNCTION",
    "names": [
      "#FUNCTION"
    ],
    "signatures": [],
    "summary": "表达式函数的属性。",
    "body": "表达式函数的属性。\n表达式函数不能用普通的RETURN结束，需要用`RETURNF <数值表达式>`结束。\n详情请参考用户定义的表达式函数。"
  },
  {
    "id": "Emuera/function#FUNCTIONS",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "#FUNCTIONS",
    "names": [
      "#FUNCTIONS"
    ],
    "signatures": [],
    "summary": "表达式函数的属性。",
    "body": "表达式函数的属性。\n表达式函数不能用普通的`RETURN`结束，需要用RETURNF <字符串表达式>结束。\n详情请参考用户定义的表达式函数。"
  },
  {
    "id": "Emuera/function#IF_DEBUG",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "[IF_DEBUG]～[ENDIF]",
    "names": [
      "[IF_DEBUG]",
      "[ENDIF]"
    ],
    "signatures": [],
    "summary": "从[IF_DEBUG]到[ENDIF]之间写的行只在调试模式时执行。",
    "body": "从`[IF_DEBUG]`到`[ENDIF]`之间写的行只在调试模式时执行。\n非调试模式时被视为注释行不执行。\n不过，`DEBUG`系列指令原本在非调试模式时就被忽略，因此不需要在行首添加`;#;`。\n同样，调试变量在非调试模式时也是空字符串或0，不用担心出错。\n关于调试模式请参考这里。"
  },
  {
    "id": "Emuera/function#IF_NDEBUG",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "[IF_NDEBUG]～[ENDIF]",
    "names": [
      "[IF_NDEBUG]",
      "[ENDIF]"
    ],
    "signatures": [],
    "summary": "从[IF_NDEBUG]到[ENDIF]之间写的行只在非调试模式时执行。",
    "body": "从`[IF_NDEBUG]`到`[ENDIF]`之间写的行只在非调试模式时执行。\n调试模式时被视为注释行不执行。\n与`[IF_DEBUG]`的判断正好相反。\n关于调试模式请参考这里。"
  },
  {
    "id": "Emuera/function#LOCALSIZE",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "#LOCALSIZE <常量表达式>,#LOCALSSIZE <常量表达式>",
    "names": [
      "#LOCALSIZE",
      "#LOCALSSIZE"
    ],
    "signatures": [],
    "summary": "定义变量名称及其规格的预处理器。",
    "body": "定义变量名称及其规格的预处理器。\n在函数中记录以`#`开头的预处理器时，必须紧接在函数下方。\n\n为每个函数单独指定`LOCAL`和`LOCALS`元素数量的预处理器。\n常量表达式的结果必须是大于0的整数，其他情况或包含变量的表达式或无法解释的字符串会被忽略。\n被忽略或未使用此预处理器时，按常规使用`VariableSize.csv`的设置值。\n在事件函数中使用此预处理器时，使用最先执行的设置（截至ver1800）。"
  },
  {
    "id": "Emuera/function#ONLY",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "#ONLY",
    "names": [
      "#ONLY"
    ],
    "signatures": [],
    "summary": "决定函数规格和动作的预处理器。",
    "body": "决定函数规格和动作的预处理器。\n在函数中记录以#开头的预处理器时，必须紧接在函数下方。\n\n事件函数专用属性。\n如果指定了`#ONLY`的事件函数存在，只执行这一个，不会执行其他同名事件函数。\n另外，如果有多个指定了`#ONLY`的同名事件函数，也只执行\"最初的那一个\"。"
  },
  {
    "id": "Emuera/function#SKIPSTART",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "[SKIPSTART]～[SKIPEND]",
    "names": [
      "[SKIPSTART]",
      "[SKIPEND]"
    ],
    "signatures": [],
    "summary": "这些都是预处理器行。",
    "body": "这些都是预处理器行。\n在记录这些的同行，不能在紧接其后继续记录指令、函数或注释等。\n这些在eramaker中无法解释，因此在编码时有时需要使用`;!;`。\n\n从`[SKIPSTART]`到`[SKIPEND]`之间写的行在Emuera中不会被读取和执行。\n这是有意改变Emuera和eramaker行为时使用的。\n请在不想在Emuera中执行的语句中使用。\n另外，与`;!;`一起使用时，可以在Emuera以外不执行不想执行的语句。\n详情请参考Emuera中新增的语法章节。"
  },
  {
    "id": "Emuera/function#SYSTEM_AUTOSAVE",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "@SYSTEM_AUTOSAVE",
    "names": [
      "@SYSTEM_AUTOSAVE"
    ],
    "signatures": [],
    "summary": "在自动保存时机被调用。",
    "body": "在自动保存时机被调用。\n可以自定义自动保存的内容。\n如果没有定义，将使用标准保存功能。"
  },
  {
    "id": "Emuera/function#SYSTEM_TITLE",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "@SYSTEM_TITLE",
    "names": [
      "@SYSTEM_TITLE"
    ],
    "signatures": [],
    "summary": "在csv加载完成时被调用。",
    "body": "在csv加载完成时被调用。\n另外，通过`BEGIN TITLE`也会被调用。\n通过定义`@SYSTEM_TITLE`可以使用自定义标题画面。\n如果没有定义，将使用标准标题画面。"
  },
  {
    "id": "Emuera/function#TITLE_LOADGAME",
    "pageId": "Emuera/function",
    "sourcePath": "docs/Emuera/function.zh.md",
    "localOnly": true,
    "title": "@TITLE_LOADGAME",
    "names": [
      "@TITLE_LOADGAME"
    ],
    "signatures": [],
    "summary": "在标准标题画面选择加载时被调用。",
    "body": "在标准标题画面选择加载时被调用。\n通过定义`@TITLE_LOADGAME`，可以在标题画面使用自定义加载画面。\n如果没有定义，将使用标准加载画面。\n如果定义了`@SYSTEM_TITLE`，除非明确使用[`CALL`](../Reference/CALL.zh.md)，否则不会调用`@TITLE_LOADGAME`。"
  },
  {
    "id": "Emuera/glossary#FUNCTION",
    "pageId": "Emuera/glossary",
    "sourcePath": "docs/Emuera/glossary.zh.md",
    "localOnly": true,
    "title": "#FUNCTION(S)函数",
    "names": [
      "#FUNCTION"
    ],
    "signatures": [],
    "summary": "普通启动Emuera时的模式。",
    "body": "### 通常模式\n\n普通启动Emuera时的模式。\n双击`EmueraXXXX.exe`启动时为这种模式。\n\n### 解析模式\n\n将想要解析的文件名作为命令行参数传递启动时的模式。\n将文件拖拽到`EmueraXXXX.exe`上启动时为这种模式。\n解析模式会对拖拽的文件进行语法检查。\n因此可以确认开发中文件的语法错误等。\n但因为需要检查字符串指定的元素，所以需要使用计划使用的变体的CSV文件夹。\n最好将文件拖拽到计划使用的变体的`EmueraXXXX.exe`上。\n另外，从`1738g`开始，解析模式下如果\"加载时显示报告\"已启用，\n则会显示每个加载的ERB文件中使用的函数列表。\n如果函数太多导致日志滚动，请增加配置中的日志行数。\n\n### 调试模式\n\n将`-Debug`作为命令行参数传递启动时的模式。详情请参见调试模式。\n\n### 主窗口\n\n通常启动时最初打开的窗口。\n\n### 主控制台\n\n主窗口中专门用于输入输出的部分。\n\n### 调试窗口\n\n调试模式启动时可以打开的窗口。\n\n### 调试控制台\n\n调试窗口中选择\"控制台\"标签时显示的输入输出部分。\n\n### 设置对话框\n\n从主窗口菜单的帮助、设置中打开的对话框。\n\n### 剪贴板对话框\n\n从主控制台按Ctrl+C打开的对话框。\n\n### 指令\n\n如[`PRINT`](../Reference/PRINT.zh.md)或[`WAIT`](../Reference/WAIT.zh.md)等。\n\n### 函数\n\n在ERB脚本中用`@～～`语句定义名称，通过[`CALL`](../Reference/CALL.zh.md)指令等调用的对象。\n包括可在表达式中使用的函数中用`@～～`语句定义名称的。\n\n### 事件函数\n\n函数中以`EVENT`开头并由系统调用的函数。\n如果有多个定义，全部会被调用。\n\n### 预处理器\n\n在ERB文件夹中的文件中，比其他指令先处理的行。\n以`#`开头的行，或由`[]`括起来的词语组成的行。\n以`#`开头的行可分为属性和定义，详情请参见相应部分。\n由`[]`括起来的词语组成的行表示特殊的块。\n详情请参见此页面。\n\n### 属性（预处理器）\n\n指定给函数的以`#`开头的行，是决定函数规格和动作的预处理器。\n有用于控制事件函数执行时行为的`#PRI`、`#LATER`、`#SINGLE`、`#ONLY`，\n有用于指定表达式函数种类的`#FUNCTION`、`#FUNCTIONS`。\n\n### 定义（预处理器）\n\n以`#`开头的行，是定义变量名称及其规格的预处理器。\n指定给函数的有用于指定`LOCAL`、`LOCALS`变量元素数的`#LOCALSIZE`、`#LOCALSSIZE`，\n有用于定义变量的`#DIM`、`#DIMS`，有用于在ERH中定义DEFINE宏的`#DEFINE`。\n\n### 表达式中可使用的函数\n\n可在表达式中调用的\"函数\"。\n\"函数\"不仅包括上述函数，还包括后述的内置函数。\n在多数编程语言中简称为\"函数\"。\n\n### 表达式函数\n\n表达式中可使用函数的简称。\n与编程语言中的表达式函数（匿名函数）或内联函数无关。\n\n### 内置函数\n\n表达式函数中，Emuera原有内置且无需`@～～`语句定义即可使用的。\n如`ABS(X)`或`GETTIME()`等。\n虽然有些混淆，但不符合上述函数的定义。\n可以认为是\"表达式中可使用的指令\"。\n\n### 用户定义函数\n\n用户定义的函数。\n在ERB脚本中用`@～～`语句定义名称，通过[`CALL`](../Reference/CALL.zh.md)指令等调用的。\n即与上述函数是同一概念。\n\n用@～～语句定义名称，带有#FUNCTION(S)属性的。\n即是函数又是表达式函数的函数。\n\n### 行\n\n从换行符到下一个换行符的内容。\n在编程相关领域也称为物理行。\n虽然有些混淆，但在编辑器相关领域常称为逻辑行。\n\n### 语句\n\n语句或逻辑行是Emuera中的一个处理单元。\n多数语句由一个指令及其参数，或变量、赋值运算符和表达式组成。\n在ERB中有一行一语句的铁则，因此行和语句几乎同义。\n本Wiki中也不特别区分。\n\n### 表达式\n\n变量、常量、表达式函数、非赋值运算符、括号及其组合。\n赋值运算符只能作为赋值语句的第一个运算符使用，不能在表达式中使用。\n\n### 数值表达式\n\n求值结果（运算结果）为数值的表达式。\n例如，`A+B`、`STR == \"あいう\"`等。\n\n### 字符串表达式\n\n求值结果（运算结果）为字符串的表达式。\n例如，`STR + STR:1`、`\"あ\" * 10`等。\n\n### 伪变量\n\n如RAND或CHARANUM等可写成变量形式但实际不是变量的东西。\n内部动作类似于表达式函数。\n\n### 角色登记编号 (CharaID)\n\n日文「キャラ登録番号」。当前游戏状态中动态分配给角色的索引值，从0开始连续分配。通过`MASTER`、`TARGET`、`ASSI`、`PLAYER`等变量访问。角色添加时分配新编号，删除后重新排列。角色变量的第一维使用此编号。\n\n### 角色注册编号 (NO)\n\n日文「キャラ番号」。在`CharaXX.CSV`文件中定义的固定编号，通过`NO`变量访问。与登记编号 (CharaID) 不同，角色注册编号是静态的，不会随角色的添加/删除而改变。`ADDCHARA`指令使用此编号指定要添加的角色模板。\n\n### 角色变量\n\n记录角色状态的变量，如`BASE`、`ABL`、`TALENT`、`EXP`等。访问方式为`VAR:登记编号(CharaID):元素编号`，例如`BASE:TARGET:0`表示调教中角色的第一个基础参数。\n\n### 数组变量\n\n具有多个元素的变量。\n数组变量的元素数可通过`VariableSize.csv`更改，通常在脚本中不会增减，\n但部分局部变量可在脚本中指定数组元素数。\n\n### 角色变量\n\n记录角色状态的变量。\n与C语言等的char型变量无关。\n因其特性，随`ADDCHARA`或`DELCHARA`导致的角色增减，元素数也会增减。\n如`NO:TARGET`等，以与数组变量相同的格式指定元素，因此在eramaker说明中被当作数组变量之一，但本Wiki中区分角色变量和数组变量。\n\n### 二维数组变量\n\n既是角色变量又是数组变量的变量。\n如`CFLAG:TARGET:2`，接受2个参数（可省略）。\n因为是角色变量，所以第一参数表示角色登记编号 (CharaID)。\n另外，随角色增减，第一维度的元素数也会增减。\n第二维度的元素数只能通过`VariableSize.csv`更改，在脚本中不会增减。\n\n本Wiki中除eramaker规格说明外，不使用\"二维数组\"这一术语。\n而使用\"既是角色变量又是数组变量\"这样的称呼。\n\n### 多维数组变量\n\n如`DITEMYTPE`等二维数组变量及`TA`等三维数组变量。\n如`DA:0:1`或`TA:1:2:3`，接受2个或3个参数。\n多维数组变量的元素数只能通过`VariableSize.csv`更改，在脚本中不会增减。\n另外，多维数组变量的参数不能省略。\n\n### 角色多维数组变量\n\n既是角色变量又是多维数组变量的变量。\n如`CFLAG:TARGET:0:2`，接受3个参数（不可省略）。\n因为是角色变量，所以第一参数表示角色登记编号 (CharaID)。\n另外，随角色增减，第一维度的元素数也会增减。\n第二维度·第三维度的元素数只能通过`VariableSize.csv`更改，在脚本中不会增减。\n\n截至ver1807，符合此变量的只有`CDFLAG`。\n详情请参见`CDFLAG`。\n\n### 局部变量\n\n为每个函数（函数名）准备的变量，如`LOCAL`、`LOCALS`或私有变量等。\n关于私有变量请参见其他条目。\n`LOCAL`、`LOCALS`中私有变量以外的，实际上不是通常意义上的局部变量，\n而是名为`LOCAL@函数名`或`LOCALS@函数名`的`public static`变量。\n离开函数后值也会保留，可以从函数外部进行赋值、引用。\n另外，像递归调用那样多次调用时，值也会共享。\n\n### 全域变量\n\n属于除`LOCAL`、`LOCALS`或私有变量等以外的大多数变量，所有函数中值共享的变量。\n也可以说是通用编程语言中的全局变量概念。\n另外，通过在ERH中使用`#DIM`或`#DIMS`可以定义全局变量。\n详情请参见头文件（ERH）页面。\n\n### 全局变量\n\n可在不同存档数据间共享值的变量。全局变量也包含在全局变量中。\n与通常变量相比，保存加载或初始化的时机不同。\nEmuera的全局变量与通用编程语言中的全局变量概念无关。\n\n### 私有变量\n\n为每个函数（函数名）通过`#DIM`或`#DIMS`定义的变量。\n这些也是局部变量，因此对每个函数都是独立的。\n但是，与同样是局部变量的`LOCAL`等不同，无法从函数外部通过`@函数名`等进行赋值、引用。\n详情请参见用户定义变量页面。"
  },
  {
    "id": "Emuera/HTML_PRINT#BR",
    "pageId": "Emuera/HTML_PRINT",
    "sourcePath": "docs/Emuera/HTML_PRINT.zh.md",
    "localOnly": true,
    "title": "br",
    "names": [
      "BR"
    ],
    "signatures": [],
    "summary": "此效果是显示行的换行，所以无论有多少<br>，在CLEARLINE或LINECOUT中都视为一行。",
    "body": "进行换行。\n    此效果是显示行的换行，所以无论有多少`<br>`，在`CLEARLINE`或`LINECOUT`中都视为一行。\n\n### button, nonbutton\n\n\t<button value='～' title='～' pos='～'>文本</button>\n\t<nonbutton title='～' pos='～'>文本</nonbutton>\n\n`button`将包围的文本部分设为可点击的按钮。\n`nonbutton`将包围的文本部分显示为非按钮文本。\n\n- `value`属性\n\t只能指定给`button`。\n\t省略`value`时，将变为不可点击的与`<nonbutton>`类似的非按钮。\n\n- `title`属性\n\t指定鼠标悬停时显示的工具提示内容。\n\n- `pos`属性\n\t仅在`align`为`left`且使用了`nobr`标签时可以使用。\n\t以字体大小的百分比指定从屏幕左端的位置。\n\t例如`<button pos='300'>按钮</button>`的话，按钮将写在与`「　　　按钮」`几乎相同的位置。"
  },
  {
    "id": "Emuera/HTML_PRINT#CLEARBUTTON",
    "pageId": "Emuera/HTML_PRINT",
    "sourcePath": "docs/Emuera/HTML_PRINT.zh.md",
    "localOnly": true,
    "title": "clearbutton",
    "names": [
      "CLEARBUTTON"
    ],
    "signatures": [],
    "summary": "EM+EE中新增的功能。<clearbutton>使包围部分的按钮无效（title、pos属性功能仍保留）",
    "body": "EM+EE中新增的功能。`<clearbutton>`使包围部分的按钮无效（`title`、`pos`属性功能仍保留）\n\n- 属性`notooltip`为`true`时，按钮`title`属性也无效"
  },
  {
    "id": "Emuera/HTML_PRINT#DIV",
    "pageId": "Emuera/HTML_PRINT",
    "sourcePath": "docs/Emuera/HTML_PRINT.zh.md",
    "localOnly": true,
    "title": "div",
    "names": [
      "DIV"
    ],
    "signatures": [],
    "summary": "EM+EE中新增的功能。<div>可以在指定区域内显示包围的内容。原版 Emuera / EM+EE 及早期 Skia 变体中<div>不支持嵌套结构；桌面 Skia 引擎 1e554be8 起（Skiav19.0.1 之后的未发版提交）支持在单次 HTML_PRINT 提交内嵌套 <div>，最多 4 层（超限…",
    "body": "EM+EE中新增的功能。`<div>`可以在指定区域内显示包围的内容。原版 Emuera / EM+EE 及早期 Skia 变体中`<div>`不支持嵌套结构；桌面 Skia 引擎 `1e554be8` 起（Skiav19.0.1 之后的未发版提交）支持在单次 `HTML_PRINT` 提交内嵌套 `<div>`，最多 4 层（超限报`<div>嵌套了自身`），嵌套子盒的 `xpos`/`ypos` 相对父内容框。可以与其他标签结合使用。Skia 变体还支持`<div width='200px' ... />`的空子区域自闭合写法，无需`</div>`，`width`仍为必需属性。\n\n- `width`属性：子区域的宽度。可以像`<img>`、`<shape>`标签一样用`px`、字体大小的百分比指定。\n- `height`属性：子区域的高度。可以像`<img>`、`<shape>`标签一样用`px`、字体大小的百分比指定。\n- `xpos`属性：子区域从当前位置的横向距离。可省略。负数则靠左，正数则靠右。可以像`<img>`、`<shape>`标签一样用`px`、字体大小的百分比指定。\n- `ypos`属性：子区域从当前位置的纵向距离。可省略。负数则靠上，正数则靠下。可以像`<img>`、`<shape>`标签一样用`px`、字体大小的百分比指定。\n- `size`属性：`width`和`height`的简化。格式：`size='width,height'`。\n- `rect`属性：`xpos`、`ypos`、`width`和`height`的简化。格式：`rect='xpos,ypos,width,height'`。\n- `depth`属性：子区域的深度。可省略。负数则靠前，正数则靠后。\n- `color`属性：子区域的背景色。可省略。指定格式与`<font>`标签的`color`属性相同。该背景色 alpha 值非 0 时，div 内的行不再叠加绘制 `TEXT_BGC` 行背景（Skiav19.0.1+ 桌面 Skia／Android 0.84.0+）；省略 `color` 或 alpha 值为 0 时不影响 `TEXT_BGC`。\n\n- `display`属性：子区域的绘制形式。可省略。\n    - `relative`（默认）：在当前文字位置绘制。\n    - `absolute`：在窗口固定位置绘制，滚动时也不会移动。(0, 0)是窗口左下，ypos向上为正。\n    - `row`：横排容器，直接子 `<div>` 自左向右并排；子盒 `xpos` 被忽略，`ypos` 保留纵向偏移（桌面 Skia 引擎 `1e554be8` 起，未发版）。\n\n- `margin`属性：子区域四个边的边距区域（盒外距：上下进入块占位，左右影响并排与盒位置）。可省略。\n    - `margin='all'`：将`all`应用到四边。可使用`px`或字体大小百分比。\n    - `margin='leftRight,topBottom'`：将`leftRight`应用到上下，`leftRight`应用到左右。可使用`px`或字体大小百分比。\n    - `margin='top,leftRight,bottom'`：将`top`应用到上，`leftRight`应用到左右，`bottom`应用到下。可使用`px`或字体大小百分比。\n    - `margin='top,right,bottom,left'`：将`top`应用到上，`right`应用到右，`bottom`应用到下，`left`应用到左。可使用`px`或字体大小百分比。\n\n- `padding`属性：子区域四个边的内边距区域。可省略。指定格式与`margin`属性相同。\n- `border`属性：子区域边界的宽度。可省略。指定格式与`margin`属性相同。\n- `bcolor`属性：子区域边界的颜色。可省略。指定格式与`margin`属性类似，但颜色格式与`<font>`标签的`color`属性相同。相邻子盒共享边框时，透明回退只识别 `Color.Transparent` 精确值：`bcolor='#00000000'` 等其它 alpha=0 的颜色不会触发回退，中间共享线不画。\n- `gap`属性：横排容器（`display='row'`）内相邻子盒的横向间距。1～4 值解析同 `margin`，横向间距只使用左值 `gap.Left`，其余方向值不参与布局；`gap > 0` 时相邻子盒不共享边框（桌面 Skia 引擎 `1e554be8` 起，未发版）。\n\n- `radius`属性：子区域边界外侧的圆角（半径）。可省略。\n    - `radius='all'`：将`all`应用到四个角。可使用`px`或字体大小百分比。\n    - `radius='ltRb,rtLb'`：将`ltRb`应用到左上和右下，`rtLb`应用到右上和左下。可使用`px`或字体大小百分比。\n    - `radius='lt,rtLb,rb'`：将`lt`应用到左上，`rtLb`应用到右上和左下，`rb`应用到右下。可使用`px`或字体大小百分比。\n    - `radius='lt,rt,rb,lb'`：将`lt`应用到左上，`rt`应用到右上，`rb`应用到右下，`lb`应用到左下。可使用`px`或字体大小百分比。\n\n**布局补充（桌面 Skia 引擎 `1e554be8` 起，Skiav19.0.1 之后的未发版提交）**：`height` 省略时自动按内容撑高（`内容行数 × 行高 + padding 上下 + border 上下`，嵌套/横排时被子块撑高）；div 的视觉高进入文档流，占位行计入 `LINECOUNT`，`CLEARLINE` 先消化占位行；横排相邻子盒的相邻竖边只画一条（宽度取较宽侧、等宽取左，颜色取较宽侧、等宽取左；透明回退仅识别 `Color.Transparent`）。`radius` 在 Skia 变体中仅解析并回写，`<div>` 绘制不使用。完整规则与示例见 [HTML 标签语法](../tutorial/html-syntax.zh.md) 的 `<div>` 小节。\n\n### 字符引用\n\n如果有被`&`和`;`包围的单词，将其作为字符引用处理。\n支持的字符引用有`&amp;`、`&gt;`、`&lt;`、`&quot;`、`&apos;`、`&nbsp;`及`&#nn;`、`&#xnn;`。其中`&nbsp;`展开为普通半角空格 U+0020（不是不换行空格）。\n\n### 注释\n\n\t<!-- 注释 -->\n\n在html解析中，`<!--`和`-->`包围的文字会被忽略"
  },
  {
    "id": "Emuera/HTML_PRINT#FONT",
    "pageId": "Emuera/HTML_PRINT",
    "sourcePath": "docs/Emuera/HTML_PRINT.zh.md",
    "localOnly": true,
    "title": "font",
    "names": [
      "FONT"
    ],
    "signatures": [],
    "summary": "<font face='～' color='～' bcolor='～' size='～'>文本</font>",
    "body": "<font face='～' color='～' bcolor='～' size='～'>文本</font>\n\n更改包围部分的字体、显示颜色、按钮选中时的显示颜色、字体大小\n此标签可以嵌套\n\n- face属性\n\t指定字体名称。指定空字符串时，使用配置中指定的字体。\n\t如果指定的字体不存在或不支持，将使用\"Microsoft Sans Serif\"。\n\t（这是由于.Net Framework的System.Drawing.Font类的规格）\n\n- color属性\n\t指定文本的显示颜色。\n\t颜色指定可以使用`#FF0080`这样的十六进制格式或`red`、`blue`这样的单词格式。\n\t颜色名称遵循`.Net Framework`的`Color结构体`的定义颜色。\n\t但`Transparent`不能作为颜色名称指定。\n\n- bcolor属性\n\t指定按钮选中时的显示颜色。\n\n- size属性 [Skia]\n\t以像素为单位指定字体大小。可使用 `size='24'` 或 `size='24px'` 格式。\n\t嵌套 `<font>` 标签时继承外层字体大小设置。\n\n### b, i, u, s\n\n\t<b>粗体</b>, <i>斜体</i>, <u>下划线</u>, <s>删除线</s>\n\n将包围部分的字符分别设为粗体、斜体、带下划线、带删除线"
  },
  {
    "id": "Emuera/HTML_PRINT#IMG",
    "pageId": "Emuera/HTML_PRINT",
    "sourcePath": "docs/Emuera/HTML_PRINT.zh.md",
    "localOnly": true,
    "title": "img",
    "names": [
      "IMG"
    ],
    "signatures": [],
    "summary": "<img src='～～' srcb='～～' height='～～'>",
    "body": "<img src='～～' srcb='～～' height='～～'>\n\n在行内显示图像。\n准备图像的方法请参考资源设置。\n\n- `src`属性\n\t必需\n\t指定在`resources`文件夹的csv中创建的资源名\n\t不指定`height`或`width`时，保持纵横比，缩小或放大到纵高与字体大小一致。\n\t绘制接口为`WINAPI`时，不进行alpha混合。\n\n- `srcb`属性\n\t指定在`resources`文件夹的csv中创建的资源名\n\t`srcb`指定按钮选中时应显示的资源名。\n\t省略时使用与`src`相同的图像。\n\t图像会缩放或放大到与`src`相同的大小显示。\n\n- `height`属性\n\t以字体大小的百分比指定显示尺寸的高度。省略时为100。\n\t指定负值时，图像垂直翻转显示。\n\n- `width`属性\n\t以字体大小的百分比指定显示尺寸的宽度。省略时为0。\n\t为0时，会变为保持原图纵横比的值。\n\t指定负值时，图像水平翻转显示。\n\n- `ypos`属性\n\t以字体大小的百分比指定显示位置的纵向位置。省略时为0。\n\t请注意基准是\"字体大小\"而不是\"行高\"。\n\t横向位置的调整请使用`<shape type='space'>`或button的`pos`属性。\n\n- `px`表示\n\t对于上述属性，可以在数值后加上`px`进行像素指定\n\n- `srcm`属性\n\t类似于CBG系统的按钮映射。执行[INPUT系的扩展模式](../EMEE/EMEE_Summary.md#input)或`INPUTMOUSEKEY`命令时，将鼠标光标正下方按钮映射图像的颜色（RGB部分）赋值给`RESULT:3`（`INPUTMOUSEKEY`时为`RESULT:6`）。"
  },
  {
    "id": "Emuera/HTML_PRINT#NOBR",
    "pageId": "Emuera/HTML_PRINT",
    "sourcePath": "docs/Emuera/HTML_PRINT.zh.md",
    "localOnly": true,
    "title": "nobr",
    "names": [
      "NOBR"
    ],
    "signatures": [],
    "summary": "利用类似html的标签进行PRINT的命令。",
    "body": "### p\n\n利用类似html的标签进行`PRINT`的命令。\n参数不像`PRINT`那样的字符串，而是与`PRINTS`相同的字符串表达式，由于会自动换行，实际上接近`PRINTSL`的操作。\n`HTML_PRINT`的绘制不受`ALIGNMENT`、`SETFONT`、`COLOR`、`FONTSTYLE`命令及其类似命令的影响。\n要获得这些效果，必须全部通过标签指定。\n使用`<标签名 属性='属性值'>文本</标签名>`这样的形式。\n属性值必须用`'～'`或`\"～\"`包围。\n为了与Emuera中的字符串区别，推荐使用`'～'`包围。\n\nEM+EE的新增功能，当第二个参数为`0`（默认）以外时，将不再强制换行。\n\n\t<p align='～'>文本</p>\n\n`p`标签只能放在字符串前，`</p>`只能放在最后。\n`</p>`可以省略。\n\n- `align`属性\n\t必需\n\t相当于`ALIGNMENT`命令。可以指定`left`、`center`、`right`三种。\n\n\t<nobr>文本</nobr>\n\n相当于`PRINTSINGLE`命令的绘制\n添加此标签后，不会因超出绘制区域而进行隐式换行（可以进行由`<br>`引起的显式换行）\n但Emuera与浏览器不同，无法横向滚动，所以超出窗口宽度的部分将不可见。\n`<nobr>`只能放在第一个文本之前，`</nobr>`只能放在最后一个文本之后。\n`</nobr>`可以省略"
  },
  {
    "id": "Emuera/HTML_PRINT#SHAPE",
    "pageId": "Emuera/HTML_PRINT",
    "sourcePath": "docs/Emuera/HTML_PRINT.zh.md",
    "localOnly": true,
    "title": "shape",
    "names": [
      "SHAPE"
    ],
    "signatures": [],
    "summary": "<shape type='rect' param='～～' color='～～' bcolor='～～'>",
    "body": "<shape type='rect' param='～～' color='～～' bcolor='～～'>\n\t<shape type='space' param='～～'>\n\n在行中绘制指定图形。\n\n- `type`属性\n\t必需\n\t指定要绘制的图形类型。\n\t可以使用`rect`或`space`。\n\t- `type='rect'`\n\t\t绘制矩形。\n\t\t`param`指定1个或4个数字。\n\t\t`param`为1个时指定矩形的宽度。\n\t\t`<shape type='rect' param='400'>`绘制宽度为字体大小400%的矩形。\n\t\t`param`为4个时按`x`、`y`、`宽度`、`高度`顺序指定。\n\t\t`<shape type='rect' param='0,25,400,50'>`在行的上下中央绘制高度为字体大小50%的矩形。\n\t\t`param='400'`与`param='0,0,400,100'`意思相同。\n\t- `type='space'`\n\t\t不显示指定宽度的内容。\n\t\t例如`<shape type='space' param='400'>`只在字体大小400%的区间不绘制任何内容。\n\t\t这大约等于四个全角空格的宽度。\n\n- `param`属性\n\t必需\n\t以与字体大小的比例（百分比）指定图形绘制的参数。\n\t指定多个值时用逗号分隔。\n\n- `color`属性\n\t指定图形的颜色。指定格式与`<font>`标签相同。\n\n- `bcolor`属性\n\t指定图形按钮选中时的颜色。指定格式与`<font>`标签相同。"
  },
  {
    "id": "Emuera/in_expression_function",
    "sourcePath": "docs/Emuera/in_expression_function.zh.md",
    "title": "表达式中可使用的函数",
    "names": [],
    "signatures": [],
    "summary": "本页面解释的语法不是必需的。",
    "body": "# 表达式中可使用的函数\n**本页面解释的语法不是必需的。**\n**ERB中所有能做的事情都可以不使用\"表达式中可使用的函数\"（只是脚本会稍微变长）来执行。**\n**如果对至今为止的语法没有感到不便，则没有必要使用\"表达式中可使用的函数\"。**\n\n\"表达式中可使用的函数\"是在Emuera ver 1.712中新增的语法。\n这在许多编程语言中简称为\"函数\"。\n在eramaker basic中，将用`@～～`定义并用[`CALL`](../Reference/CALL.zh.md)调用的称为\"函数\"，因此在Emuera中将新的\"函数\"称为\"表达式中可使用的函数\"。\n以下，如无误解可能，将\"表达式中可使用的函数\"简称为函数。\n\n另外，在其他页面中\"表达式中可使用的函数\"可能会简称为\"表达式函数\"。\n但是，这与其它编程语言中的表达式函数（匿名函数）或内联函数无关。\n非内置函数、在ERB中定义使用的\"表达式中可使用的函数\"请参考用户定义的表达式函数。\n\n\"表达式中可使用的函数\"使用方法如下。\n\n\tA = ABS(A)\n\tIF STRLENS(STR:0) > A\n\t\tLOCALS:0 = %SUBSTRING(STR:0, A, 1)%\n\tENDIF\n\n这是，\n求A的绝对值并赋值给A，\n如果`STR:0`的字符串长度大于`A`，\n将`STR:0`的第`A`个字符赋值给`LOCALS:0`，\n这样的脚本。\n上述脚本可以替换为不使用\"表达式中可使用的函数\"的形式，如下所示。\n\n\tABS A\n\tA = RESULT\n\tSTRLENS STR:0\n\tIF RESULT > A\n\t\tSUBSTRING STR:0, A, 1\n\t\tLOCALS:0 = %RESULTS:0%\n\tENDIF\n\n除了`RESULT`和`RESULTS`被赋予中间值外，与上述完全相同。\n\n# 图例\n以下是对说明中符号的解释。\n例如，\n\n\tint STRLENS(str s)\n\tstr SUBSTRING(str s, int start = 0, int length = -1)\n\n等中，开头的`int`和`str`表示返回值类型。\n`int`表示整数型，`str`表示字符串型。\n以下脚本中第1行正常运行，第2行会出错。\n\n\tA = STRLENS(\"abc\")\n\tA = SUBSTRING(\"abc\", 0, 1)\n\n[`SUBSTRING`](../Reference/SUBSTRING.zh.md)的返回值是`str`，即字符串型，所以不能赋值给整数型变量`A`。虽然字符串型函数不能赋值，但在其他方面可以像字符串变量一样处理。\n\n\tSTR = %SUBSTRING(\"abc\", 0, 1)%\n\n接下来的[`STRLENS`](../Reference/STRLEN.zh.md)和`SUBSTRING`是函数名称。\n\n`()`中的文字，如`str s`表示参数。\n如果有多个参数，用`,`（逗号）分隔。`STRLENS`有1个参数，`SUBSTRING`有3个参数。\n\n参数开头的单词是参数类型。\n`STRLENS`的参数是字符串型(str)。\n`SUBSTRING`第1参数是字符串型(str)，第2和第3参数是整数型(int)。\n接下来的`str`、`start`、`length`等单词是参数名称。\n参数名称是为了在说明文中使用而设置的方便名称，不必特别在意。\n\n参数名称后面的`= 0`等表示该参数可省略，以及省略时的默认值。\n以下脚本各行都具有相同含义。\n\n\tSTR = SUBSTRING(RESULTS)\n\tSTR = SUBSTRING(RESULTS, 0)\n\tSTR = SUBSTRING(RESULTS, , -1)\n\tSTR = SUBSTRING(RESULTS, 0, -1)\n\n在省略参数时，如果不是省略最后的参数而是省略中间的参数，需要像`SUBSTRING(RESULTS, , -1)`这样用`,`表明省略了哪个参数。\n但是，如果明显知道省略了哪个参数则不需要。\n以下脚本各行都具有相同含义。\n\n\t;int RAND(int min = 0, int max)\n\tA = RAND(100)\n\tA = RAND( , 100)\n\tA = RAND(0, 100)\n\n另外，\n\n\tint GETTIME()\n\n表示没有参数。这种情况下，`()`仍是必需的（为了与变量区分）。\n\n\tint FINDCHARA(var key, ? value, int start = 0)\n\n中，`var`表示变量类型。这里传递`TALENT`等变量。\n?表示接受多种类型。\n`FINDCHARA`中，根据第1参数指定的变量，第2参数应传递的类型会改变。\n\n\tint MAX(int n, int m...)\n\n表示参数数量不限。\n\n\tM = MAX(A, B, C, D, E, F, G)\n\n将A～G中最大的数字赋值给M。\n\nEM+EE的文档中记法略有不同。"
  },
  {
    "id": "Emuera/operand",
    "sourcePath": "docs/Emuera/operand.zh.md",
    "title": "运算",
    "names": [],
    "signatures": [],
    "summary": "格式（数值）　：<赋值目标变量> = <条件表达式> ? <为真时的赋值> # <为假时的赋值>",
    "body": "# 运算\n## 运算符\n### 一元运算符\n- `~` 按位取反(按位NOT) 一元运算符（优先级最高）\n- `!` 逻辑否定(NOT) 一元运算符（优先级最高）\n\n### 二元运算符\n- `<<` 左位移。比较和位运算优先级更高，算术运算优先级更低。\n- `>>` 右位移。比较和位运算优先级更高，算术运算优先级更低。\n- `^` 按位异或(按位XOR) 优先级与&、|相同\n- `^^` 非按位异或(非按位XOR) 优先级与&&、||相同\n- `!&` 非按位与非(非按位NAND) 优先级与&&、||相同\n- `!|` 非按位或非(非按位NOR) 优先级与&&、||相同\n\n### 三元运算符\n- `?～#` 普通三元运算符 优先级在=之上，其他运算符之下（判断和结果先合并再处理）\n\n\t\t格式（数值）　：<赋值目标变量> = <条件表达式> ? <为真时的赋值> # <为假时的赋值>\n\t\t格式（字符串）：<赋值目标变量> = \\@<条件表达式> ? <为真时的赋值> # <为假时的赋值>\\@\n\n\t处理上等同于\n\n\t\tIF <条件表达式>\n\t\t\t<赋值目标变量> = <为真时的赋值>\n\t\tELSE\n\t\t\t<赋值目标变量> = <为假时的赋值>\n\t\tENDIF\n\n\t是一样的。\n\t另外，数值三元运算符，可以通过放入`()`中，在通常计算中使用，字符串三元运算符可以直接在[`PRINTFORM`](../Reference/PRINT.zh.md)系列指令中使用。\n\t不过，在`\\@～\\@`格式的三元运算符中，`#`也可以省略（省略时假值为空字符串，并会产生警告）。\n\n### 赋值运算符\n- `'=` 用于字符串型变量的字符串表达式赋值运算符 [详情请见](expression.md#form_2)\n\n### 自增·自减\n- `++` 自增\n- `--` 自减\n代替赋值语句使用。不能与其他运算符组合。\n\n## 临时运算符优先级表\n|分类               |优先级|复合赋值 |符号                         |\n|:------------------|:-----|:------------|:----------------------------|\n|否定运算符         |高    |×           |`~`, `!`                     |\n|算术运算符         |↑    |○           |`*`, `\\`, `%`                |\n|                   |      |○           |`+`, `-`                     |\n|位移运算符         |      |○           |`<<`, `>>`                   |\n|比较运算符         |      |×           |`<`, `>`, `<=`, ``>=`        |\n|                   |      |×           |`==`, `!=`                   |\n|逻辑运算符         |      |○           |`&`, `|`, `^`                |\n|                   |↓    |×           |`&&`, `!&`, `||`, `!|`, `^^`|\n|三元运算符         |低    |×           |`～?…#＿`                   |\n\n## 运算的新增\n- `==` 字符串之间的比较。不能比较数值和字符串。\n- `!=` 字符串之间的比较。\n- `<` 字符串之间的比较。比较从开头开始，找到不同字符时立即确定。\n- `>` 字符串之间的比较。\n- `<=` 字符串之间的比较。\n- `>=` 字符串之间的比较。\n- `+` 字符串之间的连接。不能对数值和字符串进行加法·连接。\n- `*` 字符串与整数的乘法。不能将字符串与字符串相乘。\n\n\t**示例**\n\n\t\tSTR:0 = % \"あ\" * 10 %\n\t\tPRINTFORML STR:0 = \"%STR:0%\"\n\t\tWAIT\n\n\t**结果**\n\n\t\tSTR:0 = \"ああああああああああ\"\n\n## 逻辑运算符的短路评估\n短路评估是指例如在`(X && Y)`这样的表达式中，当`X`为`0`时，无论`Y`的值如何，运算结果都明显为`0`，因此不评估`Y`的评估方法。\n包括吉里吉里在内的许多语言对逻辑运算符进行短路评估。\n通过这种评估方法，可以进行如下写法。\n\n\tIF (ASSI >= 0) && (NO:ASSI == 1)\n\t\t～～～\n\tELSE\n\t\t～～～\n\tENDIF\n\n当`ASSI`小于等于0时，无论`(NO:ASSI == 1)`的结果如何，整体结果都是`0`，所以不会引用`NO:ASSI`。因此也不会发生错误。\n评估顺序是左项优先，右项在后。\n\n\tIF (NO:ASSI == 1) && (ASSI >= 0)\n\n这样写的话，会先计算`(NO:ASSI == 1)`，所以在`ASSI < 0`时会出错。"
  },
  {
    "id": "Emuera/replace",
    "sourcePath": "docs/Emuera/replace.zh.md",
    "title": "_replace.csv",
    "names": [],
    "signatures": [],
    "summary": "通过在csv文件夹中放置名为_replace.csv的文件，可以进行与显示相关的设置。",
    "body": "# _replace.csv\n通过在csv文件夹中放置名为_replace.csv的文件，可以进行与显示相关的设置。\n\n## お金の単位(Currency symbol)\n在`PRINT_SHOPITEM`显示的商品价格上附加的单位。\n标准为`$`。可以是全角字符或多字符字符串。\n\n## 単位の位置(Currency symbol position)\n在`PRINT_SHOPITEM`显示的商品价格上附加的单位是位于数字前还是数字后。\n用`前`或`後`指定。标准为`後`。\n\n## 起動時簡略表示(Loading message)\n在配置中将`ロード時にレポートを表示する`功能设为OFF时，代替显示的字符串。\n标准为`Now Loading...`。\n\n## 販売アイテム数(Max shop item storage)\n在eramaker的通常SHOP处理中，`PRINT_SHOPITEM`会显示`ITEMSALES`不为0的`ITEMNAME(0～999)`全部。\n而购买处理和`@EVENTBUY`的处理只在输入了`0～99`的情况下进行，输入其他值时会调用`@USERSHOP`。\n\nEmuera也基本上重现了这个处理。\n修改`販売アイテム数`时，调用购买处理的商品范围会发生变化。\n例如，将销售商品数量设为`1000`时，输入`0～999`的情况下进行购买处理，输入负值或`1000`以上值时调用`@USERSHOP`。\n\n请注意，输入0～(销售商品数量-1)时，无论购买成功与否，都不会调用@USERSHOP。\n例如销售商品数量为1000时，\"[200] - 存档\"或\"[300] - 读档\"会被视为尝试购买200号、300号商品的处理，不会调用@USERSHOP。\n\n另外，如想增加（减少）`PRINT_SHOPITEM`显示的商品，请更改`VariableSize.csv`中`ITEMNAME`和`ITEMSALES`数组的元素数量。\n`ITEMNAME`和`ITEMSALES`数组元素数量中较小的那个将成为`PRINT_SHOPITEM`显示的商品范围。\n\n## DRAWLINE文字(DRAWLINE character)\n`[DRAWLINE](../Reference/DRAWLINE.zh.md)`指令显示的字符。\n标准为`-`。\n\n## BAR文字1(BAR character 1)\n## BAR文字2(BAR character 2)\n指定用于`[BAR](../Reference/BAR.zh.md)`或`[BARL](../Reference/BAR.zh.md)`指令的字符。\n标准为`BAR字符1`为`*`，`BAR字符2`为`.`。\n这种情况下会显示为`[****....]`。\n也可以指定全角字符或多字符字符串，但请考虑显示偏移。\n另外，指定数字时，Emuera会为了将`[88881111]`等视为可点击按钮而做出不自然的动作。\n\n## システムメニュー0(System menu 0)\n## システムメニュー1(System menu 1)\n标题画面最初显示的选择项说明使用的字符串。\n标准分别为`从最初开始`、`读取后开始`，\n\n\t[0] 从最初开始\n\t[1] 读取后开始\n\n如上所示显示。\n定义`@SYSTEM_TITLE`使用自定义标题画面时，这里指定的字符串不会使用。\n请在`@SYSTEM_TITLE`中创建显示处理。\n\n## COM_ABLE初期値(Default COM_ABLE)\n在`TRAIN`中找不到`@COM_ABLE{X}`时的值。\n标准为1，未定义对应`@COM_ABLE`时视为COM可执行。\n将此值设为0时，未定义`@COM_ABLE`的情况下视为COM不可执行。\n\n## 汚れの初期値(Default Stain)\n`STAIN`初始化时赋值的值。\n用`/`分隔可以指定`STAIN:1`之后的值。\n标准为`0, 0, 2, 1, 8`。\n\n## 時間切れ表示(Time up message)\n`TINPUT`等有限时输入指令时间到时显示的字符串。\n标准为`时间到`。\n\n## EXPLVの初期値(Default EXPLV)\n指定`EXPLV`的初始值。\n用`/`分隔可以指定`EXPLV:1`之后的值。\n标准为`0, 1, 4, 20, 50, 200`。\n\n## PALAMLVの初期値(Default PALAMLV)\n指定`PALAMLV`的初始值。\n用`/`分隔可以指定`PALAMLV:1`之后的值。\n标准为`0, 100, 500, 3000, 10000, 30000, 60000, 100000, 150000, 250000`。\n\n## PBANDの初期値(Default PALAMLV)\n指定`PBAND:0`的初始值。\n标准为`4`。\n\n## RELATIONの初期値(Default RELATION)\n在`Chara**.csv`中，未指定时`RELATION`的初始值。\n标准为`0`。"
  },
  {
    "id": "Emuera/resources",
    "sourcePath": "docs/Emuera/resources.zh.md",
    "title": "资源文件（历史文档）",
    "names": [],
    "signatures": [],
    "summary": "本页描述的是原版 Emuera 的资源设置方法。Skia 版已全面重构图像资源管理（懒加载索引、SharedBitmapCache、AnimSpriteCache），资源设置说明已迁移至 资源设置 — 图像资源的准备方法。",
    "body": "# 资源文件（历史文档）\n\n!!! warning \"历史文档\"\n\n    本页描述的是原版 Emuera 的资源设置方法。Skia 版已全面重构图像资源管理（懒加载索引、SharedBitmapCache、AnimSpriteCache），资源设置说明已迁移至 [资源设置 — 图像资源的准备方法](../tutorial/resources.zh.md)。\n\n这里介绍在Emuera中显示图像所需的资源文件的准备方法。\n\n资源文件需要在可执行文件所在的文件夹中创建`resources`文件夹并将其放入其中。\n文件在`resources`文件夹内，即使是子文件夹也没关系（1.823及以上版本）。\n\n## 资源指定文件(csv)\n在`resources`文件夹中放置csv格式的文本时，会作为资源指定文件读取。格式如下。\n\n\t;注释行\n\t资源名A, 原文件名, x, y, width, height, posx, posy\n\t资源名B, 原文件名, x, y, width, height, posx, posy\n\n\t资源名C, ANIME, width, height\n\t资源名C, 原文件名, x, y, width, height, posx, posy, delay\n\t资源名C, 原文件名, x, y, width, height, posx, posy, delay\n\n- 注释行\n\t以分号开头的行作为注释行被忽略。\n\n- 精灵\n\n\t\t资源名A, 原文件名, x, y, width, height, posx, posy\n\n\t通过上述格式可以创建具有`资源名A`的精灵。\n\t资源名是作为`<img src='资源名A'>`的`src`属性的属性值使用的名称。\n\t另外，也可以以`SPRITECREATED(\"资源名A\")`这样的形式使用。\n\t资源名不能与其他资源名称重复。\n\t原文件名是图像文件的名称。包含扩展名指定。使用相对于csv文件的路径指定。\n\t不能指定csv文件上级目录的图像文件。\n\t请指定与csv文件同级或其子文件夹中的图像文件。\n\t`x, y, width, height`以像素为单位指定原图像中使用的部分。\n\t`x, y, width, height`可以省略，此时使用整个图像。\n\t`posx, posy`指定图像的相对位置。该值可以通过`SPRITEPOS`或`SPRITEMOVE`指令动态更改。\n\t`posx, posy`可以省略，此时等同于指定了`0,0`。\n\n- 动画精灵\n\n\t\t资源名C, ANIME, width, height\n\t\t资源名C, 原文件名, x, y, width, height, offsetx, offsety, delay\n\t\t资源名C, 原文件名, x, y, width, height, offsetx, offsety, delay\n\t\t……\n\n\t通过上述格式可以创建具有`资源名C`的动画精灵。\n\t要创建动画精灵，需要在文件名处写`ANIME`并指定精灵整体的尺寸。\n\t此`width, height`必须是正整数。不能省略。\n\t从下一行开始，指定动画的各个帧图像。\n\t各帧的定义方法与普通精灵相同。\n\t`delay`以毫秒为单位指定该帧的显示时间。省略时为`1000ms`。\n\t注意，Emuera标准情况下在[`INPUT`](../Reference/INPUT.zh.md)等等待时间内不进行重绘，因此动画精灵看起来像是静止在特定帧。\n\t请执行`SETANIMETIMER`指令以在INPUT中进行重绘。\n\t`SETANIMETIMER`指令的详细信息请参考指令说明。\n\n## 图像文件\n显示图像需要图像文件。\n图像文件准备为`bmp`、`jpg`、`png`格式之一并放入`resources`文件夹中。\nEM+EE中通过捆绑库也可以使用`webp`格式\n在ERB内可以通过`GCREATEFROMFILE`生成图形\n\n## 注意事项\ncsv文件中指定的所有图像文件会在Emuera启动时展开到内存中并占用内存直至结束。\n比起读取大量图像文件，建议将图像合成为一个单一文件并指定范围使用，这样在内存和速度上都有利。\n另外，适当时机进行`GCREATEFROMFILE`与`GDISPOSE`、`SPRITECREATE`与`SPRITEDISPOSE`的处理也很有效\n在配置的绘制接口中指定`WINAPI`时，通过`GDI`处理，不进行Alpha混合。\n绘制接口为`Graphics`或`TextRenderer`时，通过`GDI+`处理，进行Alpha混合。\n放大缩小也因`WINAPI(GDI)`与`Graphics`或`TextRenderer(GDI+)`而略有不同。\n\n!!! info \"Skia 版特性变更\"\n\n    以上注意事项仅适用于原版 Emuera（GDI/GDI+ 渲染）。Skia 版采用以下新机制：\n\n    - **懒加载**：CSV 预加载仅建立索引，图片首次渲染时才解码，不再启动时全量加载\n    - **SharedBitmapCache**：全局 LRU 位图池（max 200），同一文件只解码一次\n    - **AnimSpriteCache**：动画精灵 LRU 缓存（max 6），超出自动释放\n    - **SPRITECREATEFROMFILE**：运行时动态加载，无需 CSV 预定义\n\n    详见 [HTML 与图形 — 资源设置](../tutorial/html-syntax.zh.md#resource-configuration)"
  },
  {
    "id": "Emuera/shortcut",
    "sourcePath": "docs/Emuera/shortcut.zh.md",
    "title": "快捷键",
    "names": [],
    "signatures": [],
    "summary": "Emuera可以通过快捷键执行几种操作。",
    "body": "# 快捷键\nEmuera可以通过快捷键执行几种操作。\n也介绍EmueraEM+EE新增的功能。\n\n!!! note \"`Ctrl + B`\"\n\t将Emuera窗口最小化。\n\n!!! note \"`Ctrl + C`, `Ctrl + Insert`\"\n\t打开剪贴板对话框。\n\t此操作仅在未选择任何文字时有效。\n\t如果选择了文字，则只是复制所选文字。\n\n!!! note \"`Ctrl + V`, `Shift + Insert`\"\n\t粘贴复制的文字。\n\n!!! note \"`Ctrl + D`\"\n\t打开调试窗口。\n\t这仅在以调试模式启动时有效。\n\n!!! note \"`Ctrl + R`\"\n\t更新调试窗口内的信息。焦点不会移动。\n\t这仅在以调试模式启动时有效。\n\n!!! note \"`Ctrl + 0～9`\"\n\t将宏循环切换到组0～9。\n\n!!! note \"`Shift + F1～F12`\"\n\t将当前字符串分配为F1～F12的宏。\n\n!!! note \"`F1～F12`\"\n\t调用分配给各键的宏。\n\n!!! note \"`Esc`\"\n\t在宏执行过程中按下可中断宏。\n\n!!! note \"`Ctrl + T`\"\n\tEM+EE新增的功能。返回标题画面。\n\n!!! note \"`Ctrl + R`\"\n\tEM+EE新增的功能。重新启动。\n\n!!! note \"`Ctrl + O`\"\n\tEM+EE新增的功能。重新加载ERB。"
  },
  {
    "id": "Emuera/system_flow",
    "sourcePath": "docs/Emuera/system_flow.zh.md",
    "title": "流程图",
    "names": [],
    "signatures": [],
    "summary": "流程图使用DiagramDesigner制作。",
    "body": "# 流程图\n流程图使用`DiagramDesigner`制作。\n数据文件在此处。\n\n以下说明文中，除非特别注明，句子的主语均为Emuera.exe。\n\n## TITLE\n启动并读取erb结束后，以及执行`BEGIN TITLE`后。\n\n> 各事件函数的详细说明请参阅[事件函数](../tutorial/event-functions.zh.md)。\n\n![](../assets/images/title.gif)\n\n如果定义了`@SYSTEM_TITLE`则调用它，其他什么也不做。\n如果在`@SYSTEM_TITLE`中没有执行[`BEGIN`](../Reference/BEGIN.zh.md)指令或`LOADDATA`指令，而是执行了[`RETURN`](../Reference/RETURN.zh.md)，则由于没有要执行的处理而错误终止。\n如果没有定义`@SYSTEM_TITLE`，则执行标准的标题处理。\n标准标题画面的`[0] 从最初开始`等文字是可以更改的。\n详情请参考_replace.csv。\n\n选择`[0] 从最初开始`时，首先进行数据初始化。\n具体来说是设置`STR`或`PRINTLV`的初始值（与`RESETDATA`指令相同）、`ADDCHARA 0`等。\n接着执行`BEGIN FIRST`，转移到`FIRST`。\n\n选择`[1] 读取后开始`时，如果定义了`@TITLE_LOADGAME`则调用它。\n如果没有定义则显示标准的加载画面。\n与`LOADGAME`调用的画面略有不同。\n\n## FIRST\n在标题画面选择`[0] 从最初开始`时，以及执行`BEGIN FIRST`后。\n如果在`@EVENTFIRST`中没有执行[`BEGIN`](../Reference/BEGIN.zh.md)指令，由于没有要执行的处理而错误终止。\n\n![](../assets/images/first.gif)\n\n## SHOP\n加载后，以及执行`BEGIN SHOP`后。\n加载后的情况下不执行`@EVENTSHOP`的处理。\n\n![](../assets/images/shop.gif)\n\n调用`@SHOW_SHOP`后要求输入。此输入中，输入`0～99`则执行购买处理，其他输入则调用`@USERSHOP`。\n此范围可通过`_replace.csv`更改。详情请参考_replace.csv。\n另外，`PRINT_ITEMSHOP`指令显示的商品范围为`ITEMNAME`和`ITEMSALES`元素数中较小的一个（标准为1000）。\n\n如果调用购买处理，会判断对应的`ITEMSALES`是否不为`0`，或`MONEY`是否大于`ITEMPRICE`。\n如果购买判断失败，再次要求输入。\n在eramaker中，购买失败时会从`@SHOW_SHOP`重新开始。\n\n购买判断成功时，将`ITEM`编号赋值给`BOUGHT`变量，将`ITEM:BOUGHT`增加`1`，将`MONEY`减少`ITEMPRICE:BOUGHT`。\n调用`@EVENTBUY`并返回`@SHOW_SHOP`。\n\n只要不执行[`BEGIN`](../Reference/BEGIN.zh.md)指令，就不会离开`SHOP`。\n\n## TRAIN\n执行`BEGIN TRAIN`后。\n\n![](../assets/images/train.gif)\n\n首先初始化部分变量。\n具体来说，将`0`赋值给`ASSIPLAY:0`，将`-1`赋值给`PREVCOM:0`、`NEXTCOM:0`。\n此外将所有`TFLAG`设为`0`，将所有角色的`GOTJUELP`、`TEQUIP`、`EX`、`PALAM`、`SOURCE`全部设为0。\n最后将所有角色的`STAIN:2`设为`2`，`STAIN:3`设为`1`，`STAIN:4`设为`8`，其他设为`0`。\n\n离开`TRAIN`时不进行初始化，所以在`SHOP`中保存时，这些值会留在存档数据中。\n通过在`@SAVEINFO`等中将角色的`GOTJUEL`、`TEQUIP`、`EX`、`PALAM`等设为`0`，可以节省存档数据的大小。\n关于给`NEXTCOM`赋非负值时的动作存在严重的缺陷，因此这里不作说明。\nEmuera的`NEXTCOM`是为了重现旧代码动作（包括前述缺陷）而实现的，不设想用于新用途。\n关于`CALLTRAIN`指令请参考扩展指令。\n\n调用`@SHOW_STATUS`后显示可执行的`TRAIN`。\n对于已定义的`TRAINNAME`，寻找`@COM_ABLExx`。\n搜索范围（图中的`MAX_TRAIN`）在Emuera中为`VariableSize.csv`中指定的TRAINNAME范围，eramaker中为`2147483647`。\n如果未定义`@COM_ABLExx`或返回非0值，则可执行，显示`TRAINNAME`。\n如果`@COM_ABLExx`返回`0`，则不可执行，不显示`TRAINNAME`。\n此时记住是否可执行。（执行时不重新调用`@COM_ABLExx`。）\n\n`TRAINNAME`显示完毕后调用`@SHOW_USERCOM`。\n`@SHOW_USERCOM`后，在输入前初始化`UP`、`DOWN`、`LOSEBASE`。\n之后要求输入。\n\n将输入结果与前述`@COM_ABLExx`的结果对照，如果是可执行的命令，则调用对应的`@COMxx`。\n首先，将`TRAIN`编号赋值给`SELECTCOM`变量，将所有角色的`NOWEX`的所有元素设为0。\n接着调用`@EVENTCOM`，然后调用对应的`@COM`。\n如果`@COM`返回非0值，则调用`@SOURCE_CHECK`、`@EVENTCOMEND`，返回`@SHOW_STATUS`。\n`@SOURCE_CHECK`结束后，在调用`@EVENTCOMEND`前将所有角色的`SOURCE`的所有元素设为0。\n`@SOURCE_CHECK`结束后，如果`@EVENTCOMEND`不存在或在`@EVENTCOMEND`中没有执行`WAIT`指令，则在`@SHOW_STATUS`前产生`WAIT`。\n\n> **注**：`@SOURCE_CHECK` 是**脚本侧的系统函数**——引擎在这里只负责\"在 `@COM` 返回非 0 值之后调用它\"。它内部做什么（数值结算、口上分发……）全部由作品脚本自行实现，引擎不介入。正因如此，eraTW 一类作品会在 `@SOURCE_CHECK` 内进一步 `CALL` 自己的指令执行层（如 `@CALL_COM`，其中含 SCOM 分支与 `TFLAG:50` 解析）。排查这类流程时不要以引擎文档为准，要去读对应作品的脚本。\n如果`@COM`返回`0`则返回`@SHOW_STATUS`。\n另外，执行`UPCHECK`指令时，将`UP`和`DOWN`的值加减到`TARGET`的`PALAM`上，并将`UP`和`DOWN`的所有值设为`0`。\n如果输入结果不是可执行的命令，则调用`@USERCOM`，返回`@SHOW_STATUS`。\n\n只要不执行[`BEGIN`](../Reference/BEGIN.zh.md)指令，就不会离开`TRAIN`。\n\n## ABLUP\n执行`BEGIN ABLUP`后。\n\n![](../assets/images/ablup.gif)\n\n调用`@SHOW_JUEL`、`@SHOW_ABLUP_SELECT`，要求输入。\n\n如果输入在`0～99`范围内，则寻找对应的`@ABLUP`。\n如果定义了对应的`@ABLUP`则调用`@ABLUP`，返回`@SHOW_JUEL`。\n如果没有定义，再次要求输入。\n在eramaker中，如果没有定义则从`@SHOW_JUEL`重新开始。\n\n如果输入超出`0～99`范围，则调用`@USERABLUP`，返回`@SHOW_JUEL`。\n截至Emuera1.705，没有改变此范围的方法。\n\n只要不执行[`BEGIN`](../Reference/BEGIN.zh.md)指令，就不会离开`ABLUP`。\n\n## AFTERTRAIN\n执行`BEGIN AFTERTRAIN`后。\n如果在`@EVENTEND`中没有执行[`BEGIN`](../Reference/BEGIN.zh.md)指令，由于没有要执行的处理而错误终止。\n\n![](../assets/images/aftertrain.gif)\n\n## TURNEND\n执行`BEGIN TURNEND`后。\n如果在`@EVENTTURNEND`中没有执行[`BEGIN`](../Reference/BEGIN.zh.md)指令，由于没有要执行的处理而错误终止。\n\n![](../assets/images/turnend.gif)\n\n## LOADGAME\n执行[`LOADGAME`](../Reference/SAVEGAME.zh.md)指令时。\n[`BEGIN`](../Reference/BEGIN.zh.md)指令包含[`RETURN`](../Reference/RETURN.zh.md)指令，因此`[BEGIN]`以下的语句决不会执行，但[`LOADGAME`](../Reference/SAVEGAME.zh.md)和[`SAVEGAME`](../Reference/SAVEGAME.zh.md)指令与[`CALL`](../Reference/CALL.zh.md)指令一样会回到原来的位置。\n不过，如果执行了LOAD，则会忘记原来的位置并转移到`LOADDATAEND`。\n\n![](../assets/images/loadgame.gif)\n\n## SAVEGAME\n执行[`SAVEGAME`](../Reference/SAVEGAME.zh.md)指令时。\n调用`@SAVEINFO`的时机是在实际写入前一刻。\n\n![](../assets/images/savegame.gif)\n\n## LOADDATAEND\n在[`LOADGAME`](../Reference/SAVEGAME.zh.md)中执行LOAD后，以及执行`LOADDATA`指令后。\n在执行LOAD时，调用中的函数等之前的状态全部被清除。\n\n![](../assets/images/loaddataend1821.gif)\n\n在eramaker中这里什么也不做，转移到`@SHOW_SHOP`。\n在Emuera中，如果定义了`@SYSTEM_LOADEND`则执行`@SYSTEM_LOADEND`。\n直到`@SYSTEM_LOADEND`结束前如果执行了[`BEGIN`](../Reference/BEGIN.zh.md)指令，则转移到那里。\n否则如果定义了`@EVENTLOAD`则执行`@EVENTLOAD`。\n\n直到`@EVENTLOAD`结束前如果执行了[`BEGIN`](../Reference/BEGIN.zh.md)指令，则转移到那里。\n如果没有执行[`BEGIN`](../Reference/BEGIN.zh.md)指令，则照常转移到`@SHOW_SHOP`。\n\n## 错误处理流程（SK 专属）\n\n### THROW 异常处理\n\n当执行 `THROW` 指令时，引擎会检查是否定义了 `@BEFORE_THROW` 事件函数：\n\n```\nTHROW 指令执行\n    │\n    ├─ 检查是否已在 @BEFORE_THROW 中（防止递归）\n    │   ├─ 是 → 直接打印消息并退出\n    │   │\n    │   └─ 否 → 检查是否定义了 @BEFORE_THROW\n    │           ├─ 是 → 延迟抛出，调用 @BEFORE_THROW\n    │           │       → @BEFORE_THROW 结束后抛出异常\n    │           │\n    │           └─ 否 → 直接抛出异常\n```\n\n### 通用错误处理\n\n当发生任何未捕获的错误时（包括运行时错误、脚本错误等），引擎会检查是否定义了 `@BEFORE_ERROR` 事件函数：\n\n```\n错误发生\n    │\n    ├─ 检查是否已在 @BEFORE_ERROR 中（防止递归）\n    │   ├─ 是 → 直接处理错误并退出\n    │   │\n    │   └─ 否 → 检查是否定义了 @BEFORE_ERROR\n    │           ├─ 是 → 延迟处理，调用 @BEFORE_ERROR\n    │           │       → @BEFORE_ERROR 结束后处理错误\n    │           │\n    │           └─ 否 → 直接处理错误\n```\n\n> **SK 专属说明**：`BEFORE_THROW` 和 `BEFORE_ERROR` 事件函数是 Skia 版本新增的功能，允许脚本在异常抛出前进行拦截和处理。原版 Emuera 不支持这些事件。\n> 详见[事件函数 — BEFORE_THROW / BEFORE_ERROR](../tutorial/event-functions.zh.md#before_throw)。\n\n> **运用要点（2026-10-29 实现踏查）**：`@BEFORE_THROW` 即使被执行也**不会取消异常** — 结束后必定照常抛出，错误对话框会打断当前处理（`handleException` → 函数栈释放）。「紧急存档会跑但玩家不受打扰」是错误理解。CASEELSE 等检测位放运行期 `THROW`，未知值每到达一次玩家就被打断一次；值域校验应交给静态审计，运行期用 `DEBUGPRINT` 系＋值重置（自愈）替代。参照：[THROW](../Reference/THROW.zh.md)。"
  },
  {
    "id": "Emuera/usage",
    "sourcePath": "docs/Emuera/usage.zh.md",
    "title": "Emuera使用方法",
    "names": [],
    "signatures": [],
    "summary": "需要.NET Framework 4.5环境。(EM+EE需要7.0)",
    "body": "# Emuera使用方法\n\n## 运行环境\n需要.NET Framework 4.5环境。(EM+EE需要7.0)\n已停止支持XP、Vista。已在Windows 10、11上确认可运行\n\n如果出现\"应用程序未能正确初始化\"的错误而无法启动，请安装.NET Framework 4.5。\n请从Microsoft网站下载并安装.NET Framework 4.5运行时。\n\n## 使用方法\n请将`EmueraXXX.exe`放入与`eramaker.exe`相同的文件夹中启动。\n(XXX中包含表示版本的数字，根据环境可能不显示.exe)\n如果无法启动，请阅读\"运行环境\"章节。\n启动后立即生成`emuera.config`，如果错误终止则生成`emuera.log`。\n\n基本操作与`eramaker.exe`几乎相同，但可以使用鼠标操作。\n请用鼠标指向并点击选择项（用[]括起来的数字）。\n可以使用ESC键或右键单击跳转到下一个选择项，按住右键选择选择项时，会选择并同时跳转到下一个选择项。\n其他还有，`Ctrl+V`粘贴剪贴板内容，（与`eramaker.exe`一样）按上下键调出之前的输入等。\n\n可以使用`EraMakerEx`中进行字符串转换的文件直接启动。\n但此功能默认是禁用的，如需使用请在帮助设置中勾选`使用_Rename.csv`。\n\n## 宏\nEmuera有简单的宏功能。\n例如，输入`\\e`时与按ESC键或右键单击一样，会跳转到下一个选择项。\n输入`\\n`时会在那里分割输入，进行下一个输入。\n例如，输入`0\\e\\n1\\e\\n`时，会输入0并跳转到下一个选择项，输入1并跳转到下一个选择项。\n另外，用(～～)*n括起来的输入会重复n次。\n`(0\\e\\n)*3`与`0\\e\\n0\\e\\n0\\e\\n`相同。\n另外，可以在宏执行中按ESC键，中止宏的执行。\n\n创建的宏可以与`F1-F12`键关联保存。\n按住`Shift`键并按下`F1～F12`键，将当前输入内容保存到`F1～F12`键。\n之后，按下`F1～F12键`即可输入保存的宏。\n保存的宏存储在`macro.txt`中。\n（需要启用配置选项\"使用键盘宏\"）\n\n另外，按住`Ctrl`键并按下数字`0～9`键，可以切换宏组。\n（Emuera启动后默认选择组0）\n由于可以在组0的`F1～F12`和组1的`F1～F12`中存储不同的宏，可以记忆更多的宏\n组也可以从输入框的右键菜单中更改\n\n也可以直接用文本编辑器编辑`macro.txt`\n在`宏键F○:`冒号右侧，写下按下`F○键`时要输入的宏\n`G×:宏键F○:`是选择组×时的宏\n如果更改`组×:设置为宏组×`冒号右侧的消息，\n也可以更改切换到组×时的显示字符串。\n\n## 菜单\n使用此功能需要在配置中启用`使用菜单`项目。\n默认已启用。\n\n### 文件\n#### 重新启动\n重新启动Emuera。\n如果没有保存，正在运行的游戏信息会丢失，请注意。\n\n#### 保存日志\n将过去日志另存为文件。\n保存的最大行数与历史日志行数相同。\n\n#### 返回标题画面\n返回标题。\n如果没有保存，正在运行的游戏信息会丢失，请注意。\n\n#### 重新读取代码\n保持游戏信息不变，重新读取.erb文件。\n已调用的函数会执行读取前的代码。\n调用的函数消失前的代码会留在内存中，连续使用可能导致内存不足。\n\n#### 退出\n退出Emuera\n\n### 帮助\n#### 设置\n进行配置设置。设置详细信息请参考配置。"
  },
  {
    "id": "Emuera/user_defined_in_expression_function",
    "sourcePath": "docs/Emuera/user_defined_in_expression_function.zh.md",
    "title": "用户定义的表达式函数",
    "names": [],
    "signatures": [],
    "summary": "除了内置函数外，还可以在表达式中调用用@～～定义的函数作为\"表达式中可使用的函数\"。",
    "body": "# 用户定义的表达式函数\n除了内置函数外，还可以在表达式中调用用`@～～`定义的函数作为\"表达式中可使用的函数\"。\n关于\"表达式中可使用的函数\"中的内置函数，请参考[表达式中可使用的函数](../Reference/README.zh.md)。\n\n## 格式\n被调用的函数必须带有`#FUNCTION`标志或`#FUNCTIONS`标志，并以`RETURNF`结束。\n\n添加`#FUNCTION`会被识别为返回数值的函数。\n添加`#FUNCTIONS`会被识别为返回字符串的函数。\n带有`#FUNCTION(S)`的函数不能用通常的[`RETURN`](../Reference/RETURN.zh.md)结束。而是用`RETURNF`结束。\n`RETURNF`需要指定数值表达式或字符串表达式。这必须与`#FUNCTION(S)`所指示的类型一致。\n省略`RETURNF`的参数，或在没有`RETURNF`的情况下到达函数末端时，返回`0`或空字符串。\n\n\tX = GET_CFLAG(TARGET, Y)\n\tSTR = %GET_NAME(TARGET)%\n\n\t@GET_CFLAG(ARG:0, ARG:1)\n\t#FUNCTION\n\t\tSIF ARG:0 <= 0 || ARG:0 >= CHARANUM\n\t\t\tRETURNF 0\n\t\tRETURNF CFLAG:(ARG:0):(ARG:1)\n\n\t@GET_NAME(ARG:0)\n\t#FUNCTIONS\n\t\tSIF ARG:0 <= 0 || ARG:0 >= CHARANUM\n\t\t\tRETURNF \"\"\n\t\tRETURNF NAME:(ARG:0)\n\n※虽然函数定义的参数用`()`括起来，但这不是定义时的必要语法。\n调用表达式函数时，必须使用用`()`括起来的语法。\n也可以像通常函数一样用逗号分隔函数名和参数。\n以下两行意思相同。\n\n\t@GET_CFLAG(ARG:0, ARG:1)\n\t@GET_CFLAG, ARG, ARG:1\n\n另外，可以为参数设置初始值。\n关于初始值的语法，请参考[自定义函数中的参数指定](./function.md#_2)。\n\n## 限制\n### 无法从CALL调用\n带有`FUNCTION(S)`标志的函数无法通过[`CALL`](../Reference/CALL.zh.md)等通常调用方式调用。\n只能在表达式中调用。\n\n\t\t;错误\n\t\tCALL GET_CFLAG, X, Y\n\t@GET_CFLAG(ARG:0, ARG:1)\n\t#FUNCTION\n\t\tSIF ARG:0 <= 0 || ARG:0 >= CHARANUM\n\t\t\tRETURNF 0\n\t\tRETURNF CFLAG:(ARG:0):(ARG:1)\n\n可以通过专用于调用`#FUNCTION(S)`的指令`CALLF`、`CALLFORMF`进行调用。\n\n### 部分指令不可使用\n在带有`FUNCTION(S)`标志的函数中，不能使用[`WAIT`](../Reference/WAIT.zh.md)等伴随输入的指令、`CALL`等伴随函数调用的指令。\n使用时会出错。\n\n虽然不能使用`CALL`指令，但可以在表达式中调用带有`FUNCTION(S)`标志的函数。\n另外，也可以通过`CALLF`、`CALLFORMF`指令调用`#FUNCTION(S)`。\n\n### 无法重载\n无法根据参数数量、类型的不同区分调用多个`#FUNCTION(S)`函数。\n同名函数只能定义一个，定义多个同名函数时只有第一个定义的函数有效。\n\n### 覆盖内置函数\n定义与内置函数同名的函数时，该内置函数将无法调用。\n例如，定义`@ABS`后就无法调用原来的ABS。\n内置函数被覆盖时，Emuera启动时会显示警告。\n由于内置函数被覆盖可能导致非预期动作，可以通过配置禁止函数覆盖。\n也有配置选项可以不警告即使被覆盖（仅在有意覆盖时，不推荐）。\n\n## 注意事项\n不应该在带有`FUNCTION(S)`标志的函数中改变局部变量以外的变量。\n改变局部变量以外的变量的函数（有副作用的函数）可能因后述的短路评估或表达式评估顺序等导致动作改变。\n另外，由于调试命令或调试用变量监视窗口等的意外调用，可能导致非预期动作。\n\n### 短路评估导致的调用省略\n即使表达式中有函数，也可能因短路评估而不被调用。\n\n例如以下脚本，在[`IF`](../Reference/IF.zh.md)语句中调用`GET_ASSI_CFLAG`，在`GET_ASSI_CFLAG`中修改`ASSI`。\n\n\t\tIF X || GET_ASSI_CFLAG(0)\n\t\t\tY = CFLAG:ASSI:2\n\t\tENDIF\n\t@GET_ASSI_CFLAG(ARG:0)\n\t#FUNCTION\n\t\tSIF ASSI < 0\n\t\t\tASSI = 0\n\t\tRETURNF CFLAG:ASSI:(ARG:0)\n\n乍一看，`Y = CFLAG:ASSI:2`执行时似乎不会出现`ASSI < 0`的情况。\n但是，当`X`不为`0`时，因短路评估`GET_ASSI_CFLAG`不会执行，因此可能在`ASSI < 0`状态下尝试评估`CFLAG:ASSI:2`而出错。\n\n### 因表达式评估顺序导致结果改变\n表达式中的变量·函数评估顺序是不确定的。\n有副作用的函数可能依赖于表达式中函数的调用顺序。\n请不要编写此类代码。\n虽然在相同版本的Emuera中调用顺序应该是相同的，但未来可能会更改。\n在以下脚本中，在`@ADDCHARA_CFLAG`中修改`TARGET`。\n\n\t\tX = CFLAG:TARGET:10 + ADDCHARA_CFLAG(0)\n\t@ADDCHARA_CFLAG(ARG)\n\t#FUNCTION\n\t\tADDCHARA ARG\n\t\tTARGET = CHARANUM -1\n\t\tRETURNF CFLAG:TARGET:2\n\n根据是在`@ADDCHARA_CFLAG`之前还是之后评估`CFLAG:TARGET:10`，`CFLAG:TARGET:10`所指的变量会改变。\n因此此脚本依赖于评估顺序。\n不应在带有`#FUNCTION(S)`标志的函数中使用[`ADDCHARA`](../Reference/ADDCHARA.zh.md)或给`TARGET`赋值。\n可能通过调试功能被调用\n带有`#FUNCTION(S)`标志的函数不仅可能从`*.ERB`文件中的脚本调用，还可能从调试命令或调试用变量监视窗口动态调用。\n特别是变量监视频繁尝试更新值，每次更新时都会调用该函数。\n有副作用的函数可能因这种调用而误动作。"
  },
  {
    "id": "Emuera/user_defined_variables",
    "sourcePath": "docs/Emuera/user_defined_variables.zh.md",
    "title": "用户定义的变量",
    "names": [],
    "signatures": [],
    "summary": "通过使用#DIM和#DIMS可以定义自己喜欢的变量。",
    "body": "# 用户定义的变量\n通过使用`#DIM`和`#DIMS`可以定义自己喜欢的变量。\n在函数内定义的变量成为仅在该函数内可用的私有变量，\n在头文件（ERH）内定义的变量成为在ERB中所有位置都可引用的全局变量。\n\n## 格式（私有变量的情况）\n在想要定义该变量的函数声明下方记录`#DIM(S) <变量名>, <元素数>{, <元素数>{, <元素数>}}`。\n`<变量名>`与函数名一样，以非数字开头，由符号仅包含`_`的任意字符串组成。\n`<元素数>`是`1～1000000`范围内的任意整数或常量表达式。省略时为`1`。\n根据给予的`<元素数>`数量，定义的变量维度会发生变化。最大为三维，无法定义四维以上的变量。\n通过`#DIM(S)`定义的私有变量可以在单一函数中定义多个。\n\n通过此方式，使用`<变量名>`指定的变量名在该函数内可用。\n变量可根据`<元素数>`指定的元素数进行赋值，但不会保存。初始值为`0`或空字符串。\n使用`#DIM`定义为整数型变量，使用`#DIMS`定义为字符串型变量。\n通过`#DIM(S)`定义的变量也可指定为其函数的参数。也可以设置初始值。\n\n\t@FIND_CSTR(KEY, VALUE)\n\t#FUNCTION\n\t#DIM LCOUNT\n\t#DIM KEY\n\t#DIMS VALUE\n\tSIF KEY < 0 || KEY >= VARSIZE(\"CSTR\")\n\t\tRETURNF -1\n\tFOR LCOUNT, 0, CHARANUM\n\t\tSIF LCOUNT == MASTER\n\t\t\tCONTINUE\n\t\tSIF CSTR:LCOUNT:KEY == VALUE\n\t\t\tRETURNF LCOUNT\n\tNEXT\n\n如上述脚本，通过根据用途命名变量，设置适当的元素数，\n也许可以改善因频繁使用不连续的`LOCAL`导致的可读性下降。\n\n## 初始值设置\n在声明一维数组变量时，可以定义初始值。\n定义了初始值的数组元素数可以省略，这种情况下初始值的数量自动成为数组的元素数。\n如果不省略元素数，则该数字成为数组的元素数。\n元素数未省略且初始值数量超过元素数时会出错。\n\n\t;因省略元素数，HOGE的元素数为3\n\t#DIM HOGE = 1,2,3\n\n\t;因未省略元素数，PUGE的元素数为100\n\t#DIM PUGE,100 = 4,5,6\n\n\t;错误（初始值数量超过指定元素数）\n\t#DIM HIGE,1 = 7,8,9\n\n\t;字符串变量也可以（用字符串表达式指定）\n\t#DIMS SHOGE = \"A\", \"B\", \"C\"\n\n另外，无法为多维数组定义初始值。\n\n## 动态变量\n像`#DIM(S) DYNAMIC <变量名>, <元素数>`这样在变量名前加入`DYNAMIC`时，定义的变量会被动态分配。\n具体来说，函数被调用时分配，在函数结束时变量和其中的值都会消失。\n（由于[`RESTART`](../Reference/RESTART.zh.md)指令是\"回到函数开头的指令\"，即使是动态分配的变量也不会重置）\n函数中调用自身（递归）时，也会为递归的次数分配变量，使递归处理行为稳定。\n但与不加`DYNAMIC`（静态变量）相比，运行速度会变慢。\n\n## 常量\n在定义一维数组变量时，在变量名前加入`CONST`，可以定义一维数组常量。\n与初始值一样，只能定义一维数组变量。\n常量声明必须有初始值，且中途无法通过赋值更改。\n另外，由于`CONST`的性质，无法与`GLOBAL`、`SAVEDATA`、`REF`、`DYNAMIC`关键字同时使用。\n另外，虽然可以指定数组元素数而不省略，但如果元素数与初始值数量不一致则会出错。\n\n\t;一维常量数组的定义\n\t#DIM CONST HOGE = 1,2,3\n\n\t;错误（初始值数量与元素数不一致）\n\t#DIM CONST PUGE,100 = 4,5,6\n\n\t;字符串变量也可以（用字符串表达式指定）\n\t#DIMS CONST SHOGE = \"A\", \"B\", \"C\"\n\n## 引用型变量\n在变量名前使用REF关键字，可以定义引用型变量。\n整数型1～3维数组、字符串型1～3维数组分别如下声明。\n\n\t#DIM REF HOGE1DIM,0\n\t#DIM REF HOGE2DIM,0,0\n\t#DIM REF HOGE3DIM,0,0,0\n\t#DIMS REF PUGE1DIM,0\n\t#DIMS REF PUGE2DIM,0,0\n\t#DIMS REF PUGE3DIM,0,0,0\n\n如果逗号数量正确，可以省略0。一维数组时也可以省略逗号。\n引用型变量没有实体，操作引用型变量时，会代替操作`REF`指令（截至ver1.815不可用）或通过引用传递接收到的变量。\n关于引用传递的详细信息，请参考函数-参数的引用传递。\n\n## 格式（全局变量的情况）\n在头文件（ERH）内记录`#DIM(S)`时，与在ERB中定义的私有变量不同，\n成为可从ERB中所有位置引用的全局变量。\n与私有变量不同，没有`DYNAMIC`、`STATIC`的区别，也无法定义使用`REF`的引用型变量，但可以像平常一样定义使用`CONST`的常量。\n作为函数中`DIM`没有的功能，可以定义可保存的变量、全局变量、角色变量。\n详情请参考头文件（ERH）项。\n\n## 限制\n### 无法使用与指令相同的名字\n不能定义与以下指令同名的变量。\n\n\t;错误\n\t#DIM PRINTFORM\n\t#DIM SELECTCASE\n\t#DIM CALL\n\t#DIM RETURN\n\t#DIM GOTO\n\t#DIM SQRT\n\t#DIM DATAFORM\n\t#DIM NOSKIP\n\t#DIM FUNC\n\t#DIM ENDFUNC\n\n可以定义与函数名·预处理器同名的变量，但不推荐。\n\n\t;不推荐\n\t#DIM EVENTFIRST\n\t#DIM COMF32\n\t#DIM COMABLE15\n\t#DIM SHOW_ABLUP_SELECT\n\t#DIM DIM\n\t#DIM PRI\n\t#DIM ONLY\n\t#DIM SKIPSTART\n\n### 无法从函数外部干预\n与其他`LOCAL@HOGE`的`LOCAL`不同，没有方法可以引用或赋值其他函数的私有变量。\n\n## `ERD(ERabasic Define)`功能\nEM+EE中新增的功能。可以在ERH中定义的变量上，像CSV变量一样使用`*.csv`文件或`*.ERD`文件设置标识符\n以下，摘自EM+EE摘要\n\n从`ERH`中定义的变量名开始准照文件加载，可以像现有`CSV`变量一样为数组命名\n`CSV`文件夹内可用的仍为传统的`\"变量名.csv\"`，`ERB`内可用的为`\"变量名.ERD\"`文件。格式与`CSV`变量文件相同。即使存在两个以上，只有定义了相同标识符时才会在启动时出错并终止。可以将不同标识符替换为相同整数\n另外，为多维数组变量命名时，可以通过在文件名后跟`@`和数字来对应各维度。从左边的下标开始对应`1`、`2`、`3`\n\n**ERH**\n\n  #DIM HOGE, 3\n  #DIM HOGE2D, 3, 3\n  #DIM HOGE3D, 3, 3, 3\n\n**文件构成**\n\n    HOGE.ERD\n    HOGE2D@1.ERD\n    HOGE2D@2.ERD\n    HOGE3D@1.ERD\n    HOGE3D@2.ERD\n    HOGE3D@3.ERD\n\n### 文件位置与合并规则\n\n- `CSV` 文件夹内使用传统的`\"变量名.csv\"`（仅顶层目录），`ERB` 文件夹内使用`\"变量名.ERD\"`（含子目录递归）。文件名匹配不区分大小写。\n- 同一个变量名同时存在 `.erd` 和 `.csv` 时**合并读取**：两个文件的标识符汇总进同一份\"标识符→下标\"字典，互补的名字都能用。\n- **只有定义了相同的标识符时才会在启动时出错并终止**（无论下标是否相同）。同一下标写不同标识符是合法的，两个名字指向同一个元素。\n\n    ; ERB/HOGE.ERD\n    0, りんご\n\n    ; CSV/HOGE.CSV\n    1, みかん\n    0, 林檎\n\n    HOGE:りんご   ; → 0（来自 ERD）\n    HOGE:みかん   ; → 1（来自 CSV）\n    HOGE:林檎     ; → 0（与 りんご 同一个元素）\n\n- 单个文件内同一下标写两行时，后一行覆盖前一行（仅警告），前一个名字失效。想给同一个下标起多个名字，要么像上面这样分两个文件写，要么使用同名 `.als` 别名文件（`HOGE.ERD` 配 `HOGE.als`，格式同样是`下标, 别名`，一个下标可挂多个别名；别名与已有标识符冲突时静默跳过，不报错）。\n\n### 与引擎内置变量的边界\n\n- ERD 只适用于在 ERH 中用 `#DIM` 定义的变量。`ITEM`、`CFLAG`、`ABL` 等引擎内置变量的名字只能在 `CSV` 文件夹内对应的 `ITEM.CSV`、`CFLAG.CSV` 等文件中定义，在 `ERB` 内放置同名的 `.ERD` 文件不会被读取。\n- 多维数组的每一维用独立文件命名（`HOGE2D@1.ERD`、`HOGE2D@2.ERD`），缺少某维文件时该维只能用数字下标。下标超出声明的元素数时该行被警告并跳过。"
  },
  {
    "id": "Emuera/variables#ARG",
    "pageId": "Emuera/variables",
    "sourcePath": "docs/Emuera/variables.zh.md",
    "localOnly": true,
    "title": "ARG",
    "names": [
      "ARG"
    ],
    "signatures": [],
    "summary": "ARG",
    "body": ""
  },
  {
    "id": "Emuera/variables#ARGS",
    "pageId": "Emuera/variables",
    "sourcePath": "docs/Emuera/variables.zh.md",
    "localOnly": true,
    "title": "ARGS",
    "names": [
      "ARGS"
    ],
    "signatures": [],
    "summary": "ARG为整数型，ARGS为字符串型。",
    "body": "局部变量。\n`ARG`为整数型，`ARGS`为字符串型。\n默认大小为`ARG`1000，`ARGS`100，可通过`VariableSize.csv`更改。\n另外，会自动确保足够的元素数，以供函数参数定义部分正常使用。（不会少于`VariableSize.csv`中指定的数值）\n\n\t@FUNC002, ARG:0, ARG:1, ARG,1100\n\t\tLOCAL = ARG:0 * ARG:1 / 100\n\t\tRETURN LOCAL\n\n这种情况下，`ARG`的元素数原本是`1000`，但在`@FUNC002`中`ARG`的元素数为0～1100共1101个。\n由于该变量设计用于函数参数传递，用于其他用途可能会降低可读性。\n\n### （用户定义的私有变量）\n\n在特定函数中定义`#DIM`或`#DIMS`定义的变量是私有变量，可按局部变量处理。\n详情请参考用户定义的变量。\n\n### 存档间共享的变量"
  },
  {
    "id": "Emuera/variables#CALLNAME",
    "pageId": "Emuera/variables",
    "sourcePath": "docs/Emuera/variables.zh.md",
    "localOnly": true,
    "title": "CALLNAME",
    "names": [
      "CALLNAME"
    ],
    "signatures": [],
    "summary": "在eramaker中不可赋值。",
    "body": "在eramaker中不可赋值。\n在Emuera中可以赋值。"
  },
  {
    "id": "Emuera/variables#CDFLAG",
    "pageId": "Emuera/variables",
    "sourcePath": "docs/Emuera/variables.zh.md",
    "localOnly": true,
    "title": "CDFLAG",
    "names": [
      "CDFLAG"
    ],
    "signatures": [],
    "summary": "数值型角色三维数组变量。",
    "body": "数值型角色三维数组变量。\n\n\tCDFLAG:MASTER:0:2\n\n等的第一参数为角色登记编号 (CharaID)，与传统角色变量相同，\n但需要第二和第三参数。\n\n### （用户定义的角色变量）\n\n在ERH中定义`#DIM CHARADATA`或`#DIMS CHARADATA`定义的变量成为角色变量，可像`CFLAG`等一样自由处理。\n详情请参考头文件（ERH）。\n\n### csv相关\n\n### csv变量\n\n用于引用在各csv中定义的值的变量。\n使用方法例如`TALENTNAME`和`talent.csv`的关系相同。\n全部为不可赋值、不保存的一维数组变量。\n如果csv中未定义，返回0或空字符串。\n\n|变量名     |文件   |类型      |元素数|\n|:----------|:----------|:-------|:-----|\n|ITEMPRICE  |item.csv   |整数型  |1000  |\n|TRAINNAME  |train.csv  |字符串型|1000  |\n|BASENAME   |base.csv   |字符串型|100   |\n|EQUIPNAME  |equip.csv  |字符串型|100   |\n|EQUIPNAME  |tequip.csv |字符串型|100   |\n|STAINNAME  |stain.csv  |字符串型|1000  |\n|EXNAME     |ex.csv     |字符串型|100   |\n|SOURCENAME |source.csv |字符串型|100   |\n|FLAGNAME   |flag.csv   |字符串型|10000 |\n|TFLAGNAME  |tflag.csv  |字符串型|1000  |\n|CFLAGNAME  |cflag.csv  |字符串型|1000  |\n|TCVARNAME  |tcvar.csv  |字符串型|100   |\n|STRNAME    |strname.csv|字符串型|20000 |\n|TSTRNAME   |tstr.csv   |字符串型|100   |\n|CSTRNAME   |cstr.csv   |字符串型|100   |\n|SAVESTRNAME|savestr.csv|字符串型|100   |\n|CDFLAGNAME1|cdflag1.csv|字符串型|1     |\n|CDFLAGNAME2|cdflag2.csv|字符串型|1     |\n|GLOBALNAME |global.csv |字符串型|100   |\n|GLOBALSNAME|globals.csv|字符串型|100   |\n\n请不要混淆`cstr.csv`等与`str.csv`的作用。\n`str.csv`是决定赋值给变量`STR`的值的文件，而`cstr.csv`是确定`CSTRNAME`的文件。\n确定`STRNAME`的文件是`strname.csv`。请注意`str.csv`和`strname.csv`的用法。\n\n### gamebase.csv变量\n\n用于引用在`gamebase.csv`中定义的值的变量。\n全部为非数组、不可赋值、不保存的变量。\n\n|变量名               |关键字              |类型    |\n|:--------------------|:-------------------|:-------|\n|GAMEBASE_AUTHOR      |作者                |字符串型|\n|GAMEBASE_INFO        |追加信息            |字符串型|\n|GAMEBASE_YEAR        |制作年              |字符串型|\n|GAMEBASE_TITLE       |标题                |字符串型|\n|GAMEBASE_GAMECODE    |代码                |整数型  |\n|GAMEBASE_VERSION     |版本                |整数型  |\n|GAMEBASE_ALLOWVERSION|版本差异承认        |整数型  |\n|GAMEBASE_DEFAULTCHARA|最初就在的角色      |整数型  |\n|GAMEBASE_NOITEM      |无道具              |整数型  |"
  }
];
