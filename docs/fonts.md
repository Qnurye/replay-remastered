# 移动端字体

界面、唱片印字和海报共用[字体配置](../src/lib/styles/font-stacks.ts)。简中、繁中、日文和韩文分别优先使用设备上的对应字体。设备缺少宋体或黑体时，浏览器会按文字选择相应的 Noto 子集。网页字体由本站提供，曲名和艺人名不会发送给外部字体服务。本地生成的 SVG 封面在图内声明系统字体，优先匹配标题和艺人使用的文字。

首页标志和操作按钮各自使用小字集。首页标题使用 Inter Black 和对应语言的 Noto Sans CJK Black 标题字集，约 2 至 4 KB。粗体版的曲风标题、画像标题和年龄单位使用另一份 Noto Sans CJK Black 小字集，只在显示这些文字时加载。进入报告后，数字、单位、曲名和特殊符号按需加载。常用字集无法覆盖唱片资料时，[字体加载器](../src/lib/styles/font-loading.ts) 才引入相应的分片索引。繁中有独立的曲名字集和 Noto Sans TC 分片。字体加载完成后会重新测量正文、分段控件和悬浮按钮。海报最多等待字体 2.2 秒，超时先用可用字体绘制，迟到的字体只重绘当前海报。

## 繁体中文

手动选择的语言优先。浏览器使用繁体中文或粤语时，按语言标签中的文字体系和地区选择繁中。繁中正文优先使用苹方繁体、苹方香港、微软正黑体或 Noto Sans CJK TC，标题优先使用宋体繁体等衬线字体。网页字体无法加载时，浏览器仍能根据元素的语言和系统字体选字。

曲名和艺人名共同提供字形线索。例如「月亮代表我的心」中的字都繁简共用，「鄧麗君」可以确定这条曲目用繁中字形。[曲名判断](../src/lib/i18n/catalog-language.ts) 只选择字体，不改写曲库内容。没有足够线索时保留界面字体。日文和韩文界面以及带假名或谚文的曲目不做这项推断。

字符表来自 Unicode 17.0 的 Unihan 数据。生成脚本从台湾、香港、澳门的核心字符集中筛选有对应简体写法的字，排除简化形式包含自身的条目。日本核心字符集中未列入两岸及港澳核心字符集的字（例如「髙」）用于排除日文人名。更新 Unicode 版本时，在仓库根目录运行以下命令并核对许可。

```sh
curl -fsSL --retry 2 https://www.unicode.org/Public/17.0.0/ucd/Unihan.zip -o /tmp/Replay-Unihan.zip
python3 scripts/traditional-forms.py /tmp/Replay-Unihan.zip
```

## 更新字集

构建直接使用仓库里的 WOFF2 和 CSS。只有改动字体来源、需要补充界面字形或首屏字集时才需要重新生成。在仓库根目录安装锁文件指定的依赖后，运行以下命令。首次下载的原始字体约 235 MB，可以复用本地目录。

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
uv run --python 3.13 --with fonttools==4.69.1 --with brotli==1.2.1 python scripts/subset-fonts.py "$font_source"
pnpm exec vitest run src/lib/styles/__tests__ src/lib/poster/__tests__/render-poster.test.ts
```

提交生成的 `src/lib/styles/fonts/` 文件。原始 OTF 和 TTF 留在本地。升级字体依赖时一并核对[字体许可](../public/font-licenses.txt)。

网站图标是 Inter Black 的「’26」字形。换年份时先改脚本里的 `mark`，升级 Inter 后也要重新生成 `public/` 里的四个图标：

```sh
uv run --python 3.13 --with fonttools==4.69.1 --with brotli==1.2.1 python scripts/render-icons.py
```

## 验证

用空缓存打开首页，然后进入示例报告。在网络面板按 `woff2` 过滤，首页应只请求所用语言和样式的字体。切换语言后检查标题和控件，打开带有升降号或生僻字的曲目并保存海报。阻止字体请求或调低网速时，首页仍应可操作，海报应能保存。
