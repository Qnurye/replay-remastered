# 移动端字体

界面、唱片印字和海报共用[字体配置](../src/lib/styles/font-stacks.ts)。简中、繁中、日文和韩文分别优先使用设备上的对应字体。设备缺少宋体或黑体时，浏览器会按文字选择相应的 Noto 子集。网页字体由本站提供，曲名和艺人名不会发送给外部字体服务。本地生成的 SVG 封面在图内声明系统字体，优先匹配标题和艺人使用的文字。

首页标志和操作按钮各自使用小字集。首页标题使用 Inter Black 和对应语言的 Noto Sans CJK Black 标题字集，约 2 至 4 KB。粗体版的曲风标题、画像标题和年龄单位使用另一份 Noto Sans CJK Black 小字集，只在显示这些文字时加载。进入报告后，数字、单位、曲名和特殊符号按需加载。常用字集无法覆盖唱片资料时，[字体加载器](../src/lib/styles/font-loading.ts) 才引入相应的分片索引。繁中正文、宋体标题和粗体标题各有独立的分片索引。字体加载完成后会重新测量正文、分段控件和悬浮按钮。海报最多等待字体 2.2 秒，超时先用可用字体绘制，迟到的字体只重绘当前海报。

## 衬线标题

曲名、专辑、艺人、作曲人和曲风的衬线标题按整段选字。先用系统衬线体排版，在后台测量相同文字所需的网页字体。[标题选字](../src/lib/styles/title-serif.ts)只计算已经加载的 `Replay Display` 和 `Replay Extended Serif` 字形。整段中日韩文字和全角标点都有对应字形后，才一起切换到 Noto。若系统宋体只缺部分字，会按需补齐同一标题的其余字形。分片仍在加载或请求失败时，整段保留系统衬线体，由浏览器的 `serif` 兜底。正文、粗黑体标题和乐谱符号沿用各自的字体。

系统宋体和 Noto 的字面中心可能不同。页面和海报用「中文」测量本机字体的实际字面中心，按字号对齐 Noto Serif CJK 的排版中心。Noto 的每个 em 为 1000 单位，上升部为 880，下降部为 120，中心位于基线上方 0.38 em。含拉丁字母或数字的标题保留原有基线。

分片加载器用较宽的 `unicode-range` 触发索引请求。同一个文件在 `Replay Display` 下只声明它实际包含的字形，避免把分片索引的触发范围误判为已加载的字形。四个地区各有一份按需加载的标点和人名异体字补充字集。繁中另外保留原字体缺少的 11 个方言用字。

## 简体中文

简中宋体标题优先使用系统宋体。设备没有宋体时，`Replay Display SC` 按需加载标题、数字单位和其他界面用字。补充字集收录了正文有、标题缺的字，所以「你未讲过的」和「国语流行」能整行使用 Noto Serif CJK SC。曲名、艺人名和曲风名都可以使用这套字体，正文和粗黑体标题沿用各自的字体。

进入报告后，[标题预加载](../src/lib/styles/report-fonts.ts)用单曲页和流派页即将显示的文字和标点测量宋体。由浏览器按实际缺字请求字体，避免翻页时才开始下载。这个步骤不阻塞翻页，首页和轻量恢复模式会跳过它。

遇到字集外的汉字时，`Replay Catalog Serif SC` 补上 Fontsource 缺少的 GB 2312 汉字，并触发[简中宋体分片索引](../src/lib/styles/fonts/catalog-sc/serif.css)加载。浏览器根据文字选择 Noto Serif SC 分片，其余字由 Noto Serif CJK SC 每片最多 208 字补齐。两者合计覆盖 U+4E00 至 U+9FFF。这个范围内的标题无需同时请求黑体曲库，其他文字仍可使用原有的后备字体。

## 繁体中文

手动选择的语言优先。浏览器使用繁体中文或粤语时，按语言标签中的文字体系和地区选择繁中。繁中正文优先使用苹方繁体、苹方香港、微软正黑体或 Noto Sans CJK TC，标题优先使用宋体繁体等衬线字体。网页字体无法加载时，浏览器仍能根据元素的语言和系统字体选字。

曲名和艺人名共同提供字形线索。例如「月亮代表我的心」中的字都繁简共用，「鄧麗君」可以确定这条曲目用繁中字形。[曲名判断](../src/lib/i18n/catalog-language.ts) 只选择字体，不改写曲库内容。网页和导出海报共用这条规则。粤语、台语的部分用字和注音符号也能帮助判断。没有足够线索时保留界面字体。日文和韩文界面以及带假名或谚文的曲目不做这项推断。

繁体艺人名有时会搭配简体曲名。繁中宋体索引只为自身缺少的汉字引用简中宋体分片。例如「讲」和「过」会沿用简体写法，繁中宋体已有的字形保持不变。

正文和粗体标题分别使用 Noto Sans TC 的 400 和 900 字重，宋体标题使用 Noto Serif TC。三者采用不同的网页字体名称，避免载入标题后把半粗的正文换成特粗字。系统已有繁体字体时，曲目优先沿用系统字体。首页标题仍用独立的小字集。

[字集脚本](../scripts/subset-fonts.py)核对 Fontsource 的字符范围和每个 WOFF2 文件里的实际字形。它把 Big5、CP950、香港增补字符集中的汉字取并集，扣掉已有的字形，用 Noto CJK 繁体原始字体按每片最多 256 字补齐。还包含台湾、香港、澳门核心字表中 Big5 没有的字，以及在[台语推荐用字和示例](https://github.com/yiufung/minnan-700)中发现的缺字。原字体缺少的 11 个粤语和台语用字（如「𠮶」「𪜶」「𣍐」）共用一份 [Plangothic](https://github.com/Fitzgerald-Porthmouth-Koenigsegg/Plangothic_Project/releases/tag/V2.9.5795) 常规字重子集。

繁简和日文识别表来自 Unicode 17.0 的 Unihan 数据。生成脚本从台湾、香港、澳门的核心字符集中筛选有对应简体写法的字，排除简化形式包含自身的条目。日本核心字符集中未列入两岸及港澳核心字符集的字（例如「髙」）用于排除日文人名。更新 Unicode 版本时，在仓库根目录运行以下命令并核对许可。

```sh
curl -fsSL --retry 2 https://www.unicode.org/Public/17.0.0/ucd/Unihan.zip -o /tmp/Replay-Unihan.zip
python3 scripts/traditional-forms.py /tmp/Replay-Unihan.zip
```

## 更新字集

构建直接使用仓库里的 WOFF2 和 CSS。只有改动字体来源、需要补充界面字形或首屏字集时才需要重新生成。在仓库根目录安装锁文件指定的依赖后，运行以下命令。首次下载的原始字体约 255 MB，可以复用本地目录。

```sh
font_source="$(mktemp -d)"
cjk_commit=f8d157532fbfaeda587e826d4cd5b21a49186f7c
sans_commit=ffebf8c1ee449e544955a7e813c54f9b73848eac
for family in Sans Serif; do
  for region in sc:SimplifiedChinese tc:TraditionalChinese jp:Japanese kr:Korean; do
    file="Noto${family}CJK${region%:*}-Regular.otf"
    curl -fsSL --retry 2 "https://raw.githubusercontent.com/notofonts/noto-cjk/$cjk_commit/$family/OTF/${region#*:}/$file" -o "$font_source/$file"
  done
done
for region in sc:SimplifiedChinese tc:TraditionalChinese jp:Japanese kr:Korean; do
  file="NotoSansCJK${region%:*}-Black.otf"
  curl -fsSL --retry 2 "https://raw.githubusercontent.com/notofonts/noto-cjk/$cjk_commit/Sans/OTF/${region#*:}/$file" -o "$font_source/$file"
done
curl -fsSL --retry 2 "https://raw.githubusercontent.com/notofonts/noto-fonts/$sans_commit/hinted/ttf/NotoSans/NotoSans-Regular.ttf" -o "$font_source/NotoSans-Regular.ttf"
curl -fsSL --retry 2 https://github.com/Fitzgerald-Porthmouth-Koenigsegg/Plangothic_Project/releases/download/V2.9.5795/PlangothicP1-Regular.ttf -o "$font_source/PlangothicP1-Regular.ttf"
echo "550b5d0775b15405946b18f4843df439a51e69508d7e6778d94c1f7a53dc5ad6  $font_source/PlangothicP1-Regular.ttf" | shasum -a 256 -c -
uv run --python 3.13 --with fonttools==4.69.1 --with brotli==1.2.1 python scripts/subset-fonts.py "$font_source"
pnpm exec vitest run src/lib/styles/__tests__ src/lib/poster/__tests__/render-poster.test.ts
```

提交生成的 `src/lib/styles/fonts/` 文件。原始 OTF 和 TTF 留在本地。升级字体依赖时一并核对[字体许可](../public/font-licenses.txt)。

网站图标是 Inter Black 的「’26」字形。换年份时先改脚本里的 `mark`，升级 Inter 后也要重新生成 `public/` 里的四个图标：

```sh
uv run --python 3.13 --with fonttools==4.69.1 --with brotli==1.2.1 python scripts/render-icons.py
```

## 验证

```sh
VITE_ENABLE_LIVE_MUSICKIT=true VITE_TOKEN_ENDPOINT=/token VITE_ENABLE_COUNTERS=true pnpm run build
pnpm exec playwright test tests/motion/simplified-fonts.spec.ts tests/motion/traditional-fonts.spec.ts
```

测试跳过系统字库，用导入的曲名和曲风逐字比对宋体，再用「張國榮」和生僻字检查各类分片的请求。测试还会延迟或拦截「周杰伦的歌」所需的分片，核对标题的整段切换和海报实际使用的字体。

用空缓存打开首页，然后进入示例报告。在网络面板按 `woff2` 过滤，首页应只请求所用语言和样式的字体。切换语言后检查标题和控件，打开带有升降号或生僻字的曲目并保存海报。阻止字体请求或调低网速时，首页仍应可操作，海报应能保存。
