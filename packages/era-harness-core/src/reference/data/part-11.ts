// 本文件由 scripts/build-reference.ts 生成，请勿手工修改。
//
// 数据来源：https://github.com/qirchen421/emuera.sk.doc  docs/Reference、docs/Emuera、docs/tutorial/*.zh.md
// 上游版本：ab05a9852c744b5632c2c25058ea6e11f9465b7d
// 许可：CC BY-NC 4.0（http://creativecommons.org/licenses/by-nc/4.0/）
//       与自有代码的 MITNC-1.1 分开管理，见 NOTICE-emuera-sk-doc.md
import type { ReferenceEntry } from '../types.js';

export const ENTRIES_PART_11: readonly ReferenceEntry[] = [
  {
    "id": "WHILE",
    "title": "WHILE-WEND",
    "names": [
      "WHILE",
      "WEND"
    ],
    "signatures": [
      {
        "name": "WHILE",
        "params": "`int`",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      },
      {
        "name": "WEND",
        "params": "无",
        "returns": "无",
        "engines": [
          "emuera"
        ],
        "overloads": []
      }
    ],
    "summary": "这是类似于 REPEAT～REND 或 FOR～NEXT 的一种循环结构。",
    "body": "!!! info \"API\"\n\n    ```erb\n\tWHILE bool\n\tWEND\n    ```\n\t这是类似于 `REPEAT～REND` 或 `FOR～NEXT` 的一种循环结构。\n\t只要 `WHILE` 的 `bool` 不为 0，就会重复执行循环。\n\t如果给定的条件始终满足，除非使用 `BREAK` 跳出，否则将形成无限循环。\n\t如果循环处理时间过长，Emuera 可能会报错。\n\t另外，如果通过 `GOTO` 等指令直接跳转到 `WHILE～WEND` 循环内部，当执行到 `WEND` 时，会正常跳回 `WHILE` 处进行条件判断。\n\n!!! hint \"提示\"\n\n    仅支持指令形式。\n\n### 相关项目\n- REPEAT-REND\n- FOR-NEXT\n- CONTINUE.BREAK",
    "sourcePath": "docs/Reference/WHILE.zh.md"
  },
  {
    "id": "XML_ADDATTRIBUTE",
    "title": "XML_ADDATTRIBUTE 系列",
    "names": [
      "XML_ADDATTRIBUTE",
      "XML_ADDATTRIBUTE_BYNAME"
    ],
    "signatures": [
      {
        "name": "XML_ADDATTRIBUTE",
        "params": "`int`, `string`, `string`(, `string`, `int`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`ref` `string`, `string`, `string`(, `string`, `int`, `int`)"
        ]
      },
      {
        "name": "XML_ADDATTRIBUTE_BYNAME",
        "params": "`string`, `string`, `string`(, `string`, `int`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "根据 xpath 选择的元素节点 / 属性（详见 XPath 的介绍）添加新的属性「attrName=attrValue」到指定的 XML 中。省略参数 attrValue 时，新增的属性值默认设为空字符串。当 xpath 的匹配结果存在多个时，必须将参数 doSetAll 设为 0 以外的数值才能成功新增属性。",
    "body": "!!! info \"API\"\n\n    ```erb\n    1. int XML_ADDATTRIBUTE xmlId, xpath, attrName(, attrValue, methodType, doSetAll)\n    2. int XML_ADDATTRIBUTE ref xml, xpath, attrName(, attrValue, methodType, doSetAll)\n    3. int XML_ADDATTRIBUTE_BYNAME xmlName, xpath, attrName(, attrValue, methodType, doSetAll)\n    ```\n    根据 `xpath` 选择的元素节点 / 属性（详见 [`XPath` 的介绍](https://www.octoparse.jp/blog/xpath-introduction)）添加新的属性「`attrName`=`attrValue`」到指定的 `XML` 中。省略参数 `attrValue` 时，新增的属性值默认设为空字符串。当 `xpath` 的匹配结果存在多个时，必须将参数 `doSetAll` 设为 `0` 以外的数值才能成功新增属性。\n\n    - `methodType` 为 `0` 或直接省略时，在选择的元素节点的属性列表末尾添加新属性。\n    - `methodType` 为 `1` 时，在选择的元素节点的属性之前添加新属性。\n    - `methodType` 为 `2` 时，在选择的元素节点的属性之后添加新属性。\n\n    新属性添加成功时返回新增的次数（因为可能会匹配到多个结果，导致新增复数次）；失败时返回 `0`。\n\n    1.  从以 `xmlId` 的字符串转换结果([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))为 ID 而指定的 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n    2. 从指定的 `xml` 内容中检索元素，并将新的结果重新赋值给 `xml`；`xml` 必须是变量。\n    3. 从以 `xmlName` 为 ID 而指定的 `XmlDocument` 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n\n    !!! warning \"注意\"\n\n        获取的 XML 不是真正的 `XmlNode` 节点实例，因此在 `xpath` 的开头使用「`//`」快捷表示方法并不会生效。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIMS xml = \"<xml/>\"\n\n        PRINTFORML {XML_ADDATTRIBUTE(xml, \"/xml\", \"foo\")} -> %xml%\n\n        XML_DOCUMENT 0, xml\n        PRINTFORML {XML_ADDATTRIBUTE(0, \"/xml/@foo\", \"id\", \"1\", 1)} -> %XML_TOSTR(0)%\n\n        ONEINPUT\n    ```\n    ```text\n    1 -> <xml foo=\"\" />\n    1 -> <xml id=\"1\" foo=\"\" />\n    ```",
    "sourcePath": "docs/Reference/XML_ADDATTRIBUTE.zh.md"
  },
  {
    "id": "XML_ADDNODE",
    "title": "XML_ADDNODE 系列",
    "names": [
      "XML_ADDNODE",
      "XML_ADDNODE_BYNAME"
    ],
    "signatures": [
      {
        "name": "XML_ADDNODE",
        "params": "`int`, `string`, `string`(, `int`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`ref` `string`, `string`, `string`(, `int`, `int`)"
        ]
      },
      {
        "name": "XML_ADDNODE_BYNAME",
        "params": "`string`, `string`, `string`(, `int`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "根据 xpath 选择的元素节点（详见 XPath 的介绍）添加新的元素节点到指定的 XML 中。当 xpath 的匹配结果存在多个时，必须将参数 doSetAll 设为 0 以外的数值才能成功新增节点。",
    "body": "!!! info \"API\"\n\n    ```erb\n    1. int XML_ADDNODE xmlId, xpath, nodeXml(, methodType, doSetAll)\n    2. int XML_ADDNODE ref xml, xpath, nodeXml(, methodType, doSetAll)\n    3. int XML_ADDNODE_BYNAME xmlName, xpath, nodeXml(, methodType, doSetAll)\n    ```\n    根据 `xpath` 选择的元素节点（详见 [`XPath` 的介绍](https://www.octoparse.jp/blog/xpath-introduction)）添加新的元素节点到指定的 `XML` 中。当 `xpath` 的匹配结果存在多个时，必须将参数 `doSetAll` 设为 `0` 以外的数值才能成功新增节点。\n\n    - `methodType` 为 `0` 或直接省略时，将选择的元素作为父级节点，在子节点列表末尾添加 `nodeXml` 作为子节点。\n    - `methodType` 为 `1` 时，在选择的元素节点（根节点除外）之前添加 `nodeXml` 作为兄弟节点。\n    - `methodType` 为 `2` 时，在选择的元素节点（根节点除外）之后添加 `nodeXml` 作为兄弟节点。\n\n    新节点添加成功时返回新增的次数（因为可能会匹配到多个结果，导致新增复数次）；失败时返回 `0`。\n\n    1.  从以 `xmlId` 的字符串转换结果([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))为 ID 而指定的 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n    2. 从指定的 `xml` 内容中检索元素，并将新的结果重新赋值给 `xml`；`xml` 必须是变量。\n    3. 从以 `xmlName` 为 ID 而指定的 `XmlDocument` 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n\n    !!! warning \"注意\"\n\n        获取的 XML 不是真正的 `XmlNode` 节点实例，因此在 `xpath` 的开头使用「`//`」快捷表示方法并不会生效。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIMS xml = \"<xml/>\"\n\n        PRINTFORML {XML_ADDNODE(xml, \"/xml\", \"<child/>\")} -> %xml%\n\n        XML_DOCUMENT 0, xml\n\n        PRINTFORML {XML_ADDNODE(0, \"/xml/child\", \"<brother/>\", 1)}\n        PRINTSL XML_TOSTR(0)\n\n        ONEINPUT\n    ```\n    ```text\n    1 -> <xml><child /></xml>\n    1\n    <xml><brother /><child /></xml>\n    ```",
    "sourcePath": "docs/Reference/XML_ADDNODE.zh.md"
  },
  {
    "id": "XML_GET",
    "title": "XML_GET 系列",
    "names": [
      "XML_GET",
      "XML_GET_BYNAME"
    ],
    "signatures": [
      {
        "name": "XML_GET",
        "params": "`any`, `string`(, `int`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`any`, `string`, `ref` `string[]`(, `int`)"
        ]
      },
      {
        "name": "XML_GET_BYNAME",
        "params": "`string`, `string`(, `int`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`string`, `string`, `ref` `string[]`(, `int`)"
        ]
      }
    ],
    "summary": "根据 xpath 选择的元素节点（详见 XPath 的介绍）在指定的 XML 中检索。",
    "body": "!!! info \"API\"\n\n    ```erb\n    1. int XML_GET xml, xpath(, doOutput, outputType)\n    2. int XML_GET xml, xpath, ref outputArray(, outputType)\n    3. int XML_GET_BYNAME xmlName, xpath(, doOutput, outputType)\n    4. int XML_GET_BYNAME xmlName, xpath, ref outputArray(, outputType)\n    ```\n    根据 `xpath` 选择的元素节点（详见 [`XPath` 的介绍](https://www.runoob.com/xpath/xpath-tutorial.html)）在指定的 `XML` 中检索。\n\n    对于形式 `1` 和 `2`，如果 `xml` 是字符串，则在内容的 XML 文本中检索节点。如果 `xml` 是整型数值，则在以其字符串转换结果([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))为 ID 而指定的 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 中检索节点；若 `XmlDocument` 不存在，返回 `-1`。\n\n    对于形式 `3` 和 `4`，在以 `xmlName` 为 ID 指定的 `XmlDocument` 中检索节点；若 `XmlDocument` 不存在，返回 `-1`。\n\n    同时，\n\n    - 对于形式`1`和`3`: 如果参数 `doOutput` 为 `0` 或直接省略，仅返回匹配到的结果数量；否则将匹配结果赋值给 `RESULTS`。\n    - 对于形式`2`和`4`: 如果参数 `outputArray` 为字符串数组变量，则会将匹配结果赋值给 `outputArray`。\n\n    根据参数 `outputType` 的值决定返回结果的类型：\n\n    - `1`: 节点的 `InnerText`\n    - `2`: 节点的 `InnerXml`\n    - `3`: 节点的 `OuterXml`\n    - `4`: 节点的 `Name`\n    - 其他值或直接省略: 节点的 `Value`\n\n    !!! warning \"注意\"\n\n        获取的 XML 不是真正的 `XmlNode` 节点实例，因此在 `xpath` 的开头使用「`//`」快捷表示方法并不会生效。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIMS xml = \"<test><dir readonly='false'><file name='A.txt'>InnerText内容A</file></dir><file name='B.txt'>InnerText内容B</file></test>\"\n        #DIMS nodes, 10\n        XML_DOCUMENT 0, xml\n\n        ; 直接从字符串中检索节点\n        PRINTFORML 匹配结果数量：{XML_GET(xml, \"/test//file\", 1, 3)}\n        PRINTFORML InnerXml(1)：%RESULTS:0%\n        PRINTFORML InnerXml(2)：%RESULTS:1%\n\n        ; 从 XmlDocument 中检索节点\n        PRINTFORML 匹配结果数量：{XML_GET(0, \"/test//file/@name\", 1)}\n        PRINTFORML Value(1)：%RESULTS:0%\n        PRINTFORML Value(2)：%RESULTS:1%\n        PRINTFORML 匹配结果数量：{XML_GET(0, \"/test/dir/*[1]\", nodes, 1)}\n        PRINTFORML InnerText：%nodes:0%\n\n        ONEINPUT\n    ```\n    ```text\n    匹配结果数量：2\n    InnerXml(1)：<file name=\"A.txt\">InnerText内容A</file>\n    InnerXml(2)：<file name=\"B.txt\">InnerText内容B</file>\n    匹配结果数量：2\n    Value(1)：A.txt\n    Value(2)：B.txt\n    匹配结果数量：1\n    InnerText：InnerText内容A\n    ```",
    "sourcePath": "docs/Reference/XML_GET.zh.md"
  },
  {
    "id": "XML_MANAGE",
    "title": "XML_DOCUMENT 处理系列",
    "names": [
      "XML_DOCUMENT",
      "XML_RELEASE",
      "XML_EXIST",
      "XML_MANAGE"
    ],
    "signatures": [
      {
        "name": "XML_DOCUMENT",
        "params": "`any`, `string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "XML_RELEASE",
        "params": "`any`",
        "returns": "`1`",
        "engines": [
          "em"
        ],
        "overloads": []
      },
      {
        "name": "XML_EXIST",
        "params": "`any`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "关于 XmlDocument 的生成、删除、判断是否存在的一系列函数。若 xmlId 为整数，则使用其字符串转换结果值(TOSTR)。",
    "body": "!!! info \"API\"\n\n    ```erb\n    int XML_DOCUMENT xmlId, xmlContent\n    1 XML_RELEASE xmlId\n    int XML_EXIST xmlId\n    ```\n\n    关于 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 的生成、删除、判断是否存在的一系列函数。若 `xmlId` 为整数，则使用其字符串转换结果值([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))。\n\n    - `XML_DOCUMENT`：解析 `xmlContent` 并保存为 `XmlDocument`。\n        如果已经存在 `xmlId` 对应的 `XmlDocument`（创建失败），返回 `0`；创建成功时，返回 `1`。\n    - `XML_RELEASE`：删除 `xmlId` 对应的 `XmlDocument`。\n    - `XML_EXIST`：判断 `xmlId` 对应的 `XmlDocument` 是否存在。如果存在，返回 `1`；否则返回 `0`。\n\n    !!! warning \"注意\"\n\n        关于将生成的 `XmlDocument` 保存进存档文件请参考「`XML`、`MAP`、`DataTable` 保存功能」。「タイトル画面へ戻る（返回标题界面）」或 [`RESETDATA`](https://osdn.net/projects/emuera/wiki/excom#h5-RESETDATA) 后会自动删除。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        PRINTFORML 0号XmlDocument是否存在：{XML_EXIST(0)}\n        XML_DOCUMENT 0, \"<xml/>\"\n        PRINTSL RESULT ? \"创建成功\" # \"已经存在\"\n        XML_DOCUMENT 0, \"<xml/>\"\n        PRINTSL RESULT ? \"创建成功\" # \"已经存在\"\n\n        RESETDATA  ; 自动删除所有 XmlDocument\n\n        XML_DOCUMENT 0, \"<xml/>\"\n        PRINTSL RESULT ? \"创建成功\" # \"已经存在\"\n        PRINTFORML 0号XmlDocument是否存在：{XML_EXIST(0)}\n        XML_RELEASE 0\n        PRINTFORML 0号XmlDocument是否存在：{XML_EXIST(0)}\n\n        ONEINPUT\n    ```\n    ```text\n    0号XmlDocument是否存在：0\n    创建成功\n    已经存在\n    创建成功\n    0号XmlDocument是否存在：1\n    0号XmlDocument是否存在：0\n    ```",
    "sourcePath": "docs/Reference/XML_MANAGE.zh.md"
  },
  {
    "id": "XML_REMOVEATTRIBUTE",
    "title": "XML_REMOVEATTRIBUTE 系列",
    "names": [
      "XML_REMOVEATTRIBUTE",
      "XML_REMOVEATTRIBUTE_BYNAME"
    ],
    "signatures": [
      {
        "name": "XML_REMOVEATTRIBUTE",
        "params": "`int`, `string`(, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`ref` `string`, `string`(, `int`)"
        ]
      },
      {
        "name": "XML_REMOVEATTRIBUTE_BYNAME",
        "params": "`string`, `string`(, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "从指定的 XML 中删除 xpath 选择的属性（详见 XPath 的介绍）。当 xpath 的匹配结果存在多个时，必须将参数 doSetAll 设为 0 以外的数值才能成功删除属性。删除属性成功时，返回已删除属性的数量；失败时返回 0。",
    "body": "!!! info \"API\"\n\n    ```erb\n    1. int XML_REMOVEATTRIBUTE xmlId, xpath(, doSetAll)\n    2. int XML_REMOVEATTRIBUTE ref xml, xpath(, doSetAll)\n    3. int XML_REMOVEATTRIBUTE_BYNAME xmlName, xpath(, doSetAll)\n    ```\n    从指定的 `XML` 中删除 `xpath` 选择的属性（详见 [`XPath` 的介绍](https://www.octoparse.jp/blog/xpath-introduction)）。当 `xpath` 的匹配结果存在多个时，必须将参数 `doSetAll` 设为 `0` 以外的数值才能成功删除属性。删除属性成功时，返回已删除属性的数量；失败时返回 `0`。\n\n    1.  从以 `xmlId` 的字符串转换结果([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))为 ID 而指定的 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n    2. 从指定的 `xml` 内容中检索元素，并将新的结果重新赋值给 `xml`；`xml` 必须是变量。\n    3. 从以 `xmlName` 为 ID 而指定的 `XmlDocument` 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n\n    !!! warning \"注意\"\n\n        获取的 XML 不是真正的 `XmlNode` 节点实例，因此在 `xpath` 的开头使用「`//`」快捷表示方法并不会生效。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIMS xml = \"<xml id='1' name='foo'/>\"\n\n        PRINTFORML {XML_REMOVEATTRIBUTE(xml, \"/xml/@id\")} -> %xml%\n\n        XML_DOCUMENT 0, xml\n        PRINTFORML {XML_REMOVEATTRIBUTE(0, \"/xml/@name\")} -> %XML_TOSTR(0)%\n\n        ONEINPUT\n    ```\n    ```text\n    1 -> <xml name=\"foo\" />\n    1 -> <xml />\n    ```",
    "sourcePath": "docs/Reference/XML_REMOVEATTRIBUTE.zh.md"
  },
  {
    "id": "XML_REMOVENODE",
    "title": "XML_REMOVENODE 系列",
    "names": [
      "XML_REMOVENODE",
      "XML_REMOVENODE_BYNAME"
    ],
    "signatures": [
      {
        "name": "XML_REMOVENODE",
        "params": "`int`, `string`(, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`ref` `string`, `string`(, `int`)"
        ]
      },
      {
        "name": "XML_REMOVENODE_BYNAME",
        "params": "`string`, `string`(, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "从指定的 XML 中删除（根节点除外）xpath 选择的节点（详见 XPath 的介绍）。",
    "body": "!!! info \"API\"\n\n    ```erb\n    1. int XML_REMOVENODE xmlId, xpath(, doSetAll)\n    2. int XML_REMOVENODE ref xml, xpath(, doSetAll)\n    3. int XML_REMOVENODE_BYNAME xmlName, xpath(, doSetAll)\n    ```\n    从指定的 `XML` 中删除（根节点除外）`xpath` 选择的节点（详见 [`XPath` 的介绍](https://www.octoparse.jp/blog/xpath-introduction)）。\n    当 `xpath` 的匹配结果存在多个时，必须将参数 `doSetAll` 设为 `0` 以外的数值才能成功删除节点。\n    删除节点成功时，返回已删除节点的数量；失败时返回 `0`。\n\n    1.  从以 `xmlId` 的字符串转换结果([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))为 ID 而指定的 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n    2. 从指定的 `xml` 内容中检索元素，并将新的结果重新赋值给 `xml`；`xml` 必须是变量。\n    3. 从以 `xmlName` 为 ID 而指定的 `XmlDocument` 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n\n    !!! warning \"注意\"\n\n        获取的 XML 不是真正的 `XmlNode` 节点实例，因此在 `xpath` 的开头使用「`//`」快捷表示方法并不会生效。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIMS xml = \"<xml><brother/><brother/><sister/></xml>\"\n\n        XML_DOCUMENT 0, xml\n        PRINTFORML {XML_REMOVENODE(xml, \"/xml/brother\", 1)} -> %xml%\n\n        PRINTFORML {XML_REMOVENODE(0, \"/xml/sister\", 1)}\n        PRINTSL XML_TOSTR(0)\n\n        ONEINPUT\n    ```\n    ```text\n    2 -> <xml><sister /></xml>\n    1\n    <xml><brother /><brother /></xml>\n    ```",
    "sourcePath": "docs/Reference/XML_REMOVENODE.zh.md"
  },
  {
    "id": "XML_REPLACE",
    "title": "XML_REPLACE 系列",
    "names": [
      "XML_REPLACE",
      "XML_REPLACE_BYNAME"
    ],
    "signatures": [
      {
        "name": "XML_REPLACE",
        "params": "`any`, `string`",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`int`, `string`, `string`(, `int`)",
          "`ref` `string`, `string`, `string`(, `int`)"
        ]
      },
      {
        "name": "XML_REPLACE_BYNAME",
        "params": "`string`, `string`, `string`(, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "从指定的 XML 中将 xpath 选择的节点（详见 XPath 的介绍）替换为参数 newXml（新的 XML 文本）。当 xpath 的匹配结果存在多个时，必须将参数 doSetAll 设为 0 以外的数值才能成功更新节点。更新节点成功时，返回已更新节点的数量；失败时返回 0。",
    "body": "!!! info \"API\"\n\n    ```erb\n    1. int XML_REPLACE xmlId, newXml\n    2. int XML_REPLACE xmlId, xpath, newXml(, doSetAll)\n    3. int XML_REPLACE ref xml, xpath, newXml(, doSetAll)\n    4. int XML_REPLACE_BYNAME xmlName, xpath, newXml(, doSetAll)\n    ```\n    从指定的 `XML` 中将 `xpath` 选择的节点（详见 [`XPath` 的介绍](https://www.octoparse.jp/blog/xpath-introduction)）替换为参数 `newXml`（新的 XML 文本）。当 `xpath` 的匹配结果存在多个时，必须将参数 `doSetAll` 设为 `0` 以外的数值才能成功更新节点。更新节点成功时，返回已更新节点的数量；失败时返回 `0`。\n\n    1. 将 `xmlId` 指定的 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 从根节点开始全部替换为 `newXml`。若指定的 `XmlDocument` 不存在，返回 `-1`。若 `xmlId` 为整数，则使用其字符串转换结果值([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))。\n    2. 从以 `xmlId` 的字符串转换结果(`TOSTR`)为 ID 而指定的 `XmlDocument` 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n    3. 从指定的 `xml` 内容中检索元素节点进行替换，并将新的结果重新赋值给 `xml`；`xml` 必须是变量。\n    4. 从以 `xmlName` 为 ID 而指定的 `XmlDocument` 中检索元素。若指定的 `XmlDocument` 不存在，返回 `-1`。\n\n    !!! warning \"注意\"\n\n        获取的 XML 不是真正的 `XmlNode` 节点实例，因此在 `xpath` 的开头使用「`//`」快捷表示方法并不会生效。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIMS xml = \"<xml/>\"\n\n        XML_DOCUMENT 0, xml\n        PRINTFORML {XML_REPLACE(0, \"<xml><boy/></xml>\")} -> %XML_TOSTR(0)%\n        PRINTFORML {XML_REPLACE(0, \"/xml/boy\", \"<girl/>\")} -> %XML_TOSTR(0)%\n\n        ONEINPUT\n    ```\n    ```text\n    1 -> <xml><boy /></xml>\n    1 -> <xml><girl /></xml>\n    ```",
    "sourcePath": "docs/Reference/XML_REPLACE.zh.md"
  },
  {
    "id": "XML_SET",
    "title": "XML_SET 系列",
    "names": [
      "XML_SET",
      "XML_SET_BYNAME"
    ],
    "signatures": [
      {
        "name": "XML_SET",
        "params": "`int`, `string`, `string`(, `int`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": [
          "`ref` `string`, `string`, `string`(, `int`, `int`)"
        ]
      },
      {
        "name": "XML_SET_BYNAME",
        "params": "`string`, `string`, `string`(, `int`, `int`)",
        "returns": "`int`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "从指定的 XML 中将 xpath 选择的节点（详见 XPath 的介绍）内容设为 value。当 xpath 的匹配结果存在多个时，必须将参数 doSetAll 设为 0 以外的数值才能成功更新节点。更新节点成功时，返回已更新节点的数量；失败时返回 0。",
    "body": "!!! info \"API\"\n\n    ```erb\n    1. int XML_SET xmlId, xpath, value(, doSetAll, outputType)\n    2. int XML_SET ref xml, xpath, value(, doSetAll, outputType)\n    3. int XML_SET_BYNAME xmlName, xpath, value(, doSetAll, outputType)\n    ```\n    从指定的 `XML` 中将 `xpath` 选择的节点（详见 [`XPath` 的介绍](https://www.octoparse.jp/blog/xpath-introduction)）内容设为 `value`。当 `xpath` 的匹配结果存在多个时，必须将参数 `doSetAll` 设为 `0` 以外的数值才能成功更新节点。更新节点成功时，返回已更新节点的数量；失败时返回 `0`。\n\n    1. 从以 `xmlId` 的字符串转换结果([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))为 ID 而指定的 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 中检索元素节点进行更新。若指定的 `XmlDocument` 不存在，返回 `-1`。\n    2. 从指定的 `xml` 内容中检索元素节点进行更新，并将新的结果重新赋值给 `xml`；`xml` 必须是变量。\n    3. 从以 `xmlName` 为 ID 而指定的 `XmlDocument` 中检索元素节点进行更新。若指定的 `XmlDocument` 不存在，返回 `-1`。\n\n    根据参数 `outputType` 的值决定返回结果的类型：\n\n    - `1`: 节点的 `InnerText`\n    - `2`: 节点的 `InnerXml`\n    - 其他值或直接省略: 节点的 `Value`\n\n    !!! warning \"注意\"\n\n        获取的 XML 不是真正的 `XmlNode` 节点实例，因此在 `xpath` 的开头使用「`//`」快捷表示方法并不会生效。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n        #DIMS xml = \"<test><file name='A.txt'>InnerText内容A</file><a>A</a></test>\"\n\n        ; 直接从字符串中检索节点\n        PRINTFORML 匹配结果数量：{XML_SET(xml, \"/test/*\", \"B\", 1, 1)}\n        PRINTSL xml\n        XML_DOCUMENT 0, xml\n\n        ; 从 XmlDocument 中检索节点\n        PRINTFORML 匹配结果数量：{XML_SET(0, \"/test/file/@name\", \"X.xml\")}\n        XML_GET 0, \"/test/file/@name\", 1\n        PRINTSL RESULTS\n\n        ONEINPUT\n    ```\n    ```text\n    匹配结果数量：2\n    <test><file name=\"A.txt\">B</file><a>B</a></test>\n    匹配结果数量：1\n    X.xml\n    ```",
    "sourcePath": "docs/Reference/XML_SET.zh.md"
  },
  {
    "id": "XML_TOSTR",
    "title": "XML_TOSTR",
    "names": [
      "XML_TOSTR"
    ],
    "signatures": [
      {
        "name": "XML_TOSTR",
        "params": "`any`",
        "returns": "`string`",
        "engines": [
          "em"
        ],
        "overloads": []
      }
    ],
    "summary": "以 XML 文本形式返回 xmlId 指定的 XmlDocument 中保存的内容。若 xmlId 为整数，则使用其字符串转换结果值(TOSTR)。",
    "body": "!!! info \"API\"\n\n    ```erb\n    string XML_TOSTR xmlId\n    ```\n    以 XML 文本形式返回 `xmlId` 指定的 [`XmlDocument`](https://docs.microsoft.com/zh-cn/dotnet/api/system.xml.xmldocument?view=netframework-4.8) 中保存的内容。若 `xmlId` 为整数，则使用其字符串转换结果值([`TOSTR`](https://osdn.net/projects/emuera/wiki/exmeth#h5-str.20TOSTR.28int.20value.2C.20str.20format.20.3D.20.22.22.29))。\n\n!!! hint \"提示\"\n\n    命令 / 行内函数两种写法均有效。\n\n!!! example \"示例代码\"\n\n    ```erb\n    @SYSTEM_TITLE\n\n        XML_DOCUMENT 0, \"<xml/>\"\n\n        PRINTSL XML_TOSTR(0)\n\n        ONEINPUT\n    ```\n    ```text\n    <xml />\n    ```",
    "sourcePath": "docs/Reference/XML_TOSTR.zh.md"
  }
];
