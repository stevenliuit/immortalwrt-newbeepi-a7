# 第三方来源与固定版本

本仓库基线与 vendor 进来的第三方组件来源如下，便于追溯与更新。

| 组件 | 上游仓库 | 固定版本 / 提交 | 本仓库位置 | 许可 |
|---|---|---|---|---|
| ImmortalWrt（基线） | https://github.com/immortalwrt/immortalwrt | 分支 `openwrt-25.12`，提交 `8ad73ba681cad9344e94cd4ca2093d681fe28471`（2026-07-01） | 整个仓库基线 | GPL-2.0 |
| luci-theme-aurora | https://github.com/eamonxg/luci-theme-aurora | 提交 `1e0488f3e521e965a18e6ee7735085f01dd07019`（2026-12-09），包版本 `1.4.4-r20261209` | `package/luci-theme-aurora/`（vendor 源文件，文件内容与上游一致） | Apache-2.0（附 LICENSE） |
| luci-theme-maofan | https://github.com/huladabang/luci-theme-maofan | tag `v1.3.3` = 提交 `9567391b59f43eb4e06151b61697de656cc37c48`（2026-12-24），包版本 `1.3.3-r1` | `package/luci-theme-maofan/`（vendor 自上游 `packages/luci-theme-maofan/`） | Apache-2.0 |
| fancontrol / luci-app-fancontrol | 无上游，本项目原创 | `1.0.0-r1` / `0` | `package/fancontrol/`、`package/luci-app-fancontrol/` | GPL-2.0-or-later |
| 板级 DTS | 厂商 Android 16 (kernel 6.12) `rk3576-newbeepi-a7.dts` + mainline `rk3576.dtsi` 移植 | 本仓库移植版 | `target/linux/rockchip/files/arch/arm64/boot/dts/rockchip/rk3576-newbeepi-a7.dts` | GPL-2.0+ / MIT |
| U-Boot 板级补丁 | 本项目自制 | — | `package/boot/uboot-rockchip/patches/300-board-rockchip-add-NewBeePi-A7.patch` | GPL-2.0 |

## 校验方式

vendor 文件与上游一致性通过 SHA-256 比对确认（示例）：

```sh
# maofan v1.3.3
git -C <maofan-clone> show v1.3.3:packages/luci-theme-maofan/htdocs/luci-static/maofan/cascade.css | sha256sum
# => 3d9c7be42eb19afd3d3f19b2f7e767dc8b9e4ae51e457c1e0a96a492f2fd1d1b（与本仓库一致）

# aurora 1e0488f
git -C <aurora-clone> show 1e0488f3e521e965a18e6ee7735085f01dd07019:htdocs/luci-static/aurora/main.css | sha256sum
# => d081a3a60adde155e887613ef95f8b94348c2b0d200df23c1d2fe8d5e069cbba（与本仓库一致）
```

## 更新方法

```sh
# Aurora
git clone https://github.com/eamonxg/luci-theme-aurora.git /tmp/aurora
# 覆盖 htdocs/ ucode/ root/ 到 package/luci-theme-aurora/，并同步 Makefile 中的 PKG_VERSION/PKG_RELEASE

# Maofan
git clone https://github.com/huladabang/luci-theme-maofan.git /tmp/maofan
# 用 packages/luci-theme-maofan/ 覆盖 package/luci-theme-maofan/，并同步 Makefile 版本号
```
