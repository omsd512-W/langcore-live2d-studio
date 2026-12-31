# 嵌入版 Studio

此分支基于 [Misakago / LangCore Live2D Studio 2.1.0](https://github.com/Misakago/langcore-live2d-studio/tree/5c218e4122683b6711a3696644a0f59477ba550a)。代码沿用 [AGPL-3.0-only](../LICENSE)，版权归原作者与[各贡献者](../CONTRIBUTORS.md)所有，不提供担保。仓库自带角色及展示素材另见[素材协议](ASSETS_LICENSE.md)。

2026-12-31 修改记录：增加独立嵌入版构建和运行时角色加载，停用嵌入版的站点在线人数上报。源码入口改为对应 Git 提交，移除源码压缩包的生成和下载。角色包的导入、导出与此无关。另提供可单独构建的 [OffscreenCanvas 播放器](../portrait-player/README.md)。

2027-01-01（北京时间）同步调整工作台与独立播放器的光标跟随。眼睛先看向光标，头部和肩膀依次转向同一侧，修正身体反向侧倾导致的横移。

## 重建浏览器版本

使用 Node.js 24 或更新版本、pnpm 12.8.1、Git 和 tar。在源码链接对应的提交上运行：

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build:embedded
```

构建脚本读取当前提交的 Git 树，忽略本地修改和未跟踪文件，输出在 `dist-embedded/`。其中 `entry.json` 包含 Git 提交、JS 和 CSS 入口。宿主应在工作台旁明显展示源码链接，指向 `https://github.com/omsd512-W/langcore-live2d-studio/tree/<revision>`，保留许可和署名。普通开发预览仍可使用 `pnpm run dev`。

## 角色作为外部数据

嵌入版通过同源 HTTP 请求读取 `./character/pack.json`。需要在部署目录另行放入有权使用的角色包。清单格式参照 [角色注册](../src/characters/registry.ts)，`assetBase` 为 `./character`，`rig` 为 `rig.json`，纹理路径以页面为基准，例如 `./character/parts/face.png`。不把私有角色写进源文件或提交到公开仓库。

如需试用，可在本地使用上游示例的原始 `src/characters/langcore/pack.json` 作为 `dist-embedded/character/pack.json`，保留它的 `assetBase`，将其对应的 `public/model/` 原样放在 `dist-embedded/model/`。通过本机 HTTP 服务打开 `dist-embedded/index.html`。分享上游美术时遵守其独立许可。
