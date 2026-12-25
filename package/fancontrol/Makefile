# SPDX-License-Identifier: GPL-2.0-or-later
include $(TOPDIR)/rules.mk

PKG_NAME:=fancontrol
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-or-later
PKGARCH:=all

include $(INCLUDE_DIR)/package.mk

define Package/fancontrol
  SECTION:=utils
  CATEGORY:=Utilities
  TITLE:=Configurable PWM fan temperature controller
  DEPENDS:=+kmod-hwmon-pwmfan +uci
endef

define Package/fancontrol/description
  Userspace temperature controlled multi-speed PWM fan daemon for the
  generic pwm-fan hwmon driver. Supports four cooling tiers, hysteresis,
  manual override, sensor selection, PWM polarity inversion and a
  full-speed fail-safe.
endef

define Build/Compile
endef

define Package/fancontrol/install
	$(INSTALL_DIR) $(1)/usr/sbin
	$(INSTALL_BIN) ./files/fancontrol $(1)/usr/sbin/fancontrol
	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/fancontrol.init $(1)/etc/init.d/fancontrol
	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) ./files/fancontrol.config $(1)/etc/config/fancontrol
endef

$(eval $(call BuildPackage,fancontrol))
