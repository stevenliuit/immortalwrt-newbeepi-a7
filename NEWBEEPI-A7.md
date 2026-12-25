# NewBeePi A7 (RK3576) — ImmortalWrt 支持

本仓库是在 ImmortalWrt `openwrt-25.12`（基线提交 `8ad73ba`）之上，为 **NewBeePi A7 (Rockchip RK3576)** 增加完整板级支持与默认功能配置的分支。

> 仓库说明：本仓库为**快照式提交**（单个初始提交，包含完整源码树 + 本次改动），不包含 ImmortalWrt 上游的完整历史。
> 如需上游历史，可执行：`git remote add upstream https://github.com/immortalwrt/immortalwrt.git && git fetch upstream openwrt-25.12`。
> 固件镜像不纳入仓库（见文末「固件产物」）。

## 功能概览

| 功能 | 说明 |
|---|---|
| 板级支持 | 设备 `newbee_newbeepi-a7`；DTS `rk3576-newbeepi-a7.dts`；U-Boot 变体 `u-boot-newbeepi-a7-rk3576` + 补丁 |
| 主题 | Aurora 为默认主题；Maofan 已安装、可切换（用户显式选择会被保留） |
| Docker | `docker` / `dockerd` / `docker-compose` + `luci-app-dockerman`（含中文） |
| 代理类 kmod | 预置 daed / OpenClash / PassWall 所需内核与 iptables/nftables 模块（应用本身不预装） |
| 存储 | 镜像为 640 MiB 紧凑布局，首次启动 `99_expand_rootfs` 自动扩展到整块 eMMC |
| 网络 | eth0 = LAN (192.168.1.1)，eth1 = WAN |
| 风扇 | 自研 `fancontrol` 守护进程 + `luci-app-fancontrol`（LuCI：系统 → 风扇控制） |
| USB | 修复主机口 5V VBUS（`vcc5v0_host` 增加 `regulator-always-on` / `regulator-boot-on`） |

## 本次改动文件清单

### 修改（5 个文件）
- `package/boot/uboot-rockchip/Makefile` — 新增 `u-boot-newbeepi-a7-rk3576` 变体
- `scripts/download.pl` — GitHub / sources.openwrt.org 镜像回退（国内网络）
- `target/linux/rockchip/armv8/base-files/etc/board.d/02_network` — eth0 LAN / eth1 WAN + MAC
- `target/linux/rockchip/armv8/config-6.12` — 内核选项（cgroup、pwm-fan、nft/iptables 模块等）
- `target/linux/rockchip/image/armv8.mk` — 新增 `newbee_newbeepi-a7` 设备定义与 `DEVICE_PACKAGES`

### 新增（源码）
- `package/boot/uboot-rockchip/patches/300-board-rockchip-add-NewBeePi-A7.patch`
- `package/fancontrol/`（`Makefile`、`files/fancontrol`、`files/fancontrol.init`、`files/fancontrol.config`、`test/test_fancontrol.sh`）
- `package/luci-app-fancontrol/`（`Makefile`、`htdocs/luci-static/resources/view/fancontrol.js`、`menu.d`、`acl.d`、`po/zh_Hans`）
- `package/luci-theme-aurora/`（vendor 自上游 1.4.4）
- `package/luci-theme-maofan/`（vendor 自上游 v1.3.3）
- `target/linux/rockchip/armv8/base-files/etc/uci-defaults/31_luci-theme-default-aurora`
- `target/linux/rockchip/armv8/base-files/etc/uci-defaults/99_expand_rootfs`
- `target/linux/rockchip/files/arch/arm64/boot/dts/rockchip/rk3576-newbeepi-a7.dts`
- `target/linux/rockchip/image/newbeepi-a7.bootscript`

### 文档 / 辅助
- `NEWBEEPI-A7.md`（本文件）
- `docs/SOURCES.md` — 第三方仓库来源与固定提交
- `docs/newbeepi-a7.config` — 本次构建使用的 `.config` 种子（仓库根 `.config` 被 `.gitignore` 忽略）
- `package/fancontrol/test/test_fancontrol.sh` — 守护进程离线功能测试（46 项）

## 风扇温控（重要：PWM 0 = 满速 的坑）

硬件链路：`pwm-fan`（hwmon 名 `pwmfan`，属性 `pwm1` / `pwm1_enable`）→ `pwm-rockchip-v4`（`pwm@2ade3000`，引脚 gpio4-23 / `pwm2m1-ch3`）。

**问题现象**：刷机后风扇一直满速，即使软件把 `pwm1` 写成 0。

**根因**：
1. `pwm-fan` 把 `pwm1=0` 视为「关闭 PWM 通道」（`pwm1_enable=1` 时调用 `pwm_fan_power_off()`）；
2. RK3576 的 `pwm-rockchip-v4` 驱动在输出关闭后 **引脚保持上一次电平**，而 `pwm-fan` 探测时先写 255（高电平）；
3. 风扇 PWM 输入看到恒定高电平 = 100% 占空比 → 满速。

**修复**（已合入本仓库）：
- 守护进程强制 `pwm1_enable=2`（`pwm_enable`），始终保持 PWM 输出；
- 「关闭」档改用可配置占空比 `pwm_off`（默认 **1**，约 0.4%），不再写 0；
- 写入后做读回校验并重试（`write_retries`，默认 3）——PWMv4 驱动有时写入生效却返回错误；
- `pwm_off=0` 且 `pwm_enable≠2` 时，状态里给出明确的误配置警告；
- 内核侧已移除板级 DTS 的 pwm-fan cooling trips / cooling-maps，避免与用户态守护进程争抢 PWM。

**默认档位**（`/etc/config/fancontrol`）：
- 低于 45°C：停转（`pwm_off=1`）
- 45°C：低速（PWM 100）；52°C：中速（170）；60°C：高速/满速（255）
- 回差 3°C，轮询 2 秒；传感器读取失败自动满速保护；关闭温控时保持满速

**手动测试**（LuCI 切手动模式，或 SSH）：
```sh
/usr/sbin/fancontrol raw 1     # 停转（保持通道输出）
/usr/sbin/fancontrol raw 100   # 低速
/usr/sbin/fancontrol raw 170   # 中速
/usr/sbin/fancontrol raw 255   # 满速
# 不要用 raw 0：会关闭 PWM 通道，风扇反而满速
```

## 构建

```sh
git clone https://github.com/stevenliuit/immortalwrt-newbeepi-a7.git
cd immortalwrt-newbeepi-a7
./scripts/feeds update -a && ./scripts/feeds install -a
cp docs/newbeepi-a7.config .config
make defconfig
# Go 依赖需要代理（国内网络）
GOPROXY="https://goproxy.cn,https://goproxy.io,direct" \
GOSUMDB="sum.golang.org https://sum.golang.google.cn" \
make -j12 V=s
```
产物：`bin/targets/rockchip/armv8/immortalwrt-rockchip-armv8-newbee_newbeepi-a7-{squashfs,ext4}-sysupgrade.img.gz`

## 验证记录（实机）

- 风扇：`pwm1_enable=2 + pwm1=1` 停转；64/128/255 转速递增；`pwm1_enable=1 + pwm1=0`（通道关闭）复现满速问题
- 守护进程离线测试 46 项全部通过（档位、回差、手动、反转、禁用、传感器失效、误配置告警、写入失败、raw、zones、状态文件清理）
- 存储：首次启动后 overlay 扩展到 27.1 GiB（`/dev/mmcblk0p2` 30.4 GB）
- Docker 29.6.1 + containerd 运行正常，LuCI「服务 → Docker」可用
- Aurora 主题在登录页与内页均生效；Maofan 可在主题列表切换
- USB：`vcc5v0_host` 已使能（GPIO1_C1 输出高电平），U 盘驱动（usb-storage/uas/vfat/exfat/ntfs3/ext4）已内置

## 已知问题

- USB 3.0 主机口仍有 `usb usb2-port1: Cannot enable / config error`（VBUS 供电已正常，疑似所接设备/线材或该口 SuperSpeed 走线问题；USB 2.0 设备可先测试）
- 未接 WAN（eth1）时 NTP 无法同步，系统时间停留在构建时间；Docker 拉取镜像/HTTPS 证书校验可能受影响

## 固件产物

固件镜像不纳入本仓库（体积大且超过 GitHub 单文件 100MB 限制）。最近一次构建：

| 文件 | 大小 | SHA-256 |
|---|---|---|
| `immortalwrt-rockchip-armv8-newbee_newbeepi-a7-squashfs-sysupgrade.img.gz` | 82,819,368 | `544cfa5ed967f2156b6d8ce7b34c0d11da414db0e5e9ac0289b2e1d6106a8d50` |
| `immortalwrt-rockchip-armv8-newbee_newbeepi-a7-ext4-sysupgrade.img.gz` | 106,105,530 | `892a197c1e609a76f9e84e77cb96bd45a0114f20ac46c7afee393eb128e76728` |
| `rk3576-newbeepi-a7.dtb` | 76,756 | `f2414932a1ea966ef42507b6195ba7eaa226ea611ed464559950757d42b90523` |
