# 有聊扫把 3.0.0 · 文风和营销规则参考

以下是开发时审阅的固定版本。扩展使用自行实现的中文匹配和权重，不执行下载的技能、脚本或提示词，也不联网取规则或上传帖子。评分不代表 AI 生成概率、广告投放事实或检测准确率。

- [DW-Studio / SlopLint](https://github.com/DW-Studio/sloplint/blob/db0bb76508463ff351a2f0323f071efc7ce34046/skill/SKILL.md)：清单预告、分项标题、解释句式等线索。未照搬长文权重。
- [ZeddYu / humanizer_zh](https://github.com/ZeddYu/humanizer_zh/blob/c743bc12f72fdf3a392035df139671bb539fc77a/SKILL.md)：宣传腔、多种空泛表述叠加。
- [op7418 / Humanizer-zh](https://github.com/op7418/Humanizer-zh/blob/f4518a8eab97b8bfebc66a89d34320a89bef6930/SKILL.md)：背景铺垫、结论拔高和通用收尾。
- Corey Haines 的 [Marketing Psychology](https://github.com/coreyhaines31/marketingskills/blob/47035bbd89c1b472dc54c011189d234d68e9c234/skills/marketing-psychology/SKILL.md) 和 [Copywriting](https://github.com/coreyhaines31/marketingskills/blob/47035bbd89c1b472dc54c011189d234d68e9c234/skills/copywriting/references/copy-frameworks.md)：从营销写作方法提炼人数背书、限额、价格锚点，以及从痛点到效果承诺的组合。原技能不负责判断一条帖是不是广告。

1.6.0 延续以上版本，将品牌与亲历者背书、教程成果展示作为营销结构，将教程中的重复句式和小标题作为文风结构。组合条件、权重与测试样例由本项目实现，不是原技能直接返回的分数。

## 1.7.0 热点跟推

- [Social Content Analysis](https://github.com/Trierner/social-content-analysis-skill/blob/4a81ac6058cb520d6b98dfaf4808f70b7057e038/codex/references/analysis-frameworks.md)：将吸引注意的开场、效果承诺和背书方式分开观察，组合成试用、榜单与反差式推荐的判断条件。
- [Weak Signal Synthesizer](https://github.com/onewave-ai/claude-skills/blob/57e9c62bc97c0e941c79811f2a460bcb109bfa72/weak-signal-synthesizer/SKILL.md)：参考多来源信号交叉比对。这里改为对本地已读帖子做短时间窗口匹配，至少两个不同账号出现同题推荐，不做外站监控或账号归属判断。

## 1.8.0 广告与收入推荐

页面广告标识与文案评分分别判断。主帖头部出现独立广告标识时，营销直接按 100 分处理。无标识时，收入类组合线索使用本项目的 30 / 20 / 25 / 25 权重；不分析图片，不推断作者收益或 AI 身份。

## 2.0.0 平台引流与长文

根据使用反馈新增案例背书、收益数字、低门槛、推荐清单、上手流程及变现路径的分段判断。蓝标长文只影响营销基础分，固定栏目、清单预告和箭头流程独立用于文风。分值为产品规则，详见 [评分说明](README.md)，未使用新第三方代码或在线模型。

## 2.1.0 文风和段落

沿用上述参考，增加中文口语句式、套话密度与重复修辞、段落规律和英文引用的二次包装。规则为本地启发式打分，没有训练作者身份模型，没有对生成概率进行校准。

## 2.2.0 本地统计模型

内置 Ryan Kung / Ryan Institute of Science and Technology 的 [ProseGuard-ML](https://huggingface.co/ElderRyan/ProseGuard-ML/tree/32d1551cc158d381f13890747dcd00769658b967)，遵照 [MIT 许可](model/LICENSE.txt)分发。仅使用上游编译文件 prose_guard_wasm.wasm（695448 字节，SHA-256：60f4bd7ec5abba758146eba58c6a30faf1cb1d4cc489edda26fb4b01addc0a83）。按需在扩展后台加载，校验本地文件后调用。体裁 3，灵敏度 1，读取文档级 aiPct，不向扩展外发送正文。未搭载联网脚本、第二个模型或额外运行时。

## 3.0.0 语义组合、财经引流、热点分离与本地偏好

延续上述本地启发式原则，无新增第三方代码、权限或网络请求。增加同句/邻句范围的福利与引导语义组合（支持美金等单位与换序，先做否定/反诈过滤）、热点候选提取与推广折叠分离、财经看涨跟单与权威背书组合、扩展中文秘诀清单与排比句式、预览双字数口径（去空白字符数与有效字数），以及默认关闭的本地哈希偏好学习（权重幅度封顶 ±20，不存原文或作者）。

## 上述参考资料的许可（不覆盖有聊扫把自身代码）

```
MIT License

Copyright (c) 2026 DW-Studio
Copyright (c) 2025 Siqi Chen
Copyright (c) 2026 歸藏
Copyright (c) 2025 Corey Haines
Copyright (c) 2026 Dario Carmona
Copyright (c) 2025 OneWave AI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
