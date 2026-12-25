/* SPDX-License-Identifier: GPL-2.0-or-later */

'use strict';
'require form';
'require fs';
'require uci';
'require view';

function execJson(args) {
	return L.resolveDefault(fs.exec_direct('/usr/sbin/fancontrol', args, 'json'), null);
}

function formatTemp(mc) {
	if (mc == null || isNaN(mc))
		return _('N/A');
	return (mc / 1000).toFixed(1) + ' °C';
}

function stateLabel(st) {
	switch (st.state_name) {
	case 'off':
		return _('Off');
	case 'low':
		return _('Low speed');
	case 'medium':
		return _('Medium speed');
	case 'high':
		return _('High speed');
	case 'failsafe':
		return _('Sensor failure - fail-safe full speed');
	case 'disabled':
		return _('Temperature control disabled - full speed');
	default:
		return _('Unknown');
	}
}

function statusRow(label, value) {
	return E('tr', { 'class': 'tr' }, [
		E('td', { 'class': 'td left', 'width': '30%' }, E('strong', {}, label)),
		E('td', { 'class': 'td left' }, value)
	]);
}

function renderStatus(st, zones) {
	var rows = [];
	var pwmText = _('N/A');
	var rawText = _('N/A');

	if (st.pwm != null)
		pwmText = '%d / 255 (%d%%)'.format(st.pwm, Math.round(st.pwm * 100 / 255));
	if (st.pwm_raw != null)
		rawText = '%d / 255'.format(st.pwm_raw);

	var statusValue = st.ok
		? E('span', { 'style': 'color:#2e7d32;font-weight:bold' }, _('Running normally'))
		: E('span', { 'style': 'color:#c62828;font-weight:bold' }, _('Attention required'));

	if (st.error)
		statusValue = E('div', {}, [ statusValue, E('div', { 'class': 'text-muted' }, st.error) ]);

	var zoneText = _('N/A');
	if (st.zone_used) {
		zoneText = (st.zone_type || _('Unknown')) + ' [' + st.zone_used.split('/').pop() + ']';
		if (st.zone === 'auto')
			zoneText += ' (' + _('Auto (hottest sensor)') + ')';
	}

	var updatedText = _('N/A');
	if (st.updated)
		updatedText = new Date(st.updated * 1000).toLocaleString();

	rows.push(statusRow(_('Status'), statusValue));
	rows.push(statusRow(_('Current temperature'), formatTemp(st.temp_mc)));
	rows.push(statusRow(_('Temperature source'), zoneText));
	rows.push(statusRow(_('Control mode'), st.mode === 'manual' ? _('Manual fixed speed') : _('Automatic (temperature tiers)')));
	rows.push(statusRow(_('Current fan state'), stateLabel(st)));
	rows.push(statusRow(_('Configured PWM duty'), pwmText));
	rows.push(statusRow(_('PWM value written to hardware'), rawText));
	rows.push(statusRow(_('Off state PWM duty'), st.pwm_off != null ? '%d / 255'.format(st.pwm_off) : _('N/A')));
	rows.push(statusRow(_('PWM channel mode (pwm1_enable)'),
		(st.pwm_enable != null ? st.pwm_enable : _('N/A')) + (st.pwm_enable_cur != null ? ' (' + _('currently') + ' ' + st.pwm_enable_cur + ')' : '')));
	rows.push(statusRow(_('PWM inversion'), st.invert ? _('Enabled') : _('Disabled')));
	rows.push(statusRow(_('PWM device'), st.pwm_path || _('Not found')));
	rows.push(statusRow(_('Last update'), updatedText));

	var zoneRows = (zones || []).map(function(z) {
		return E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td left' }, z.type || _('Unknown')),
			E('td', { 'class': 'td left' }, z.path.split('/').pop()),
			E('td', { 'class': 'td left' }, formatTemp(z.temp_mc))
		]);
	});

	var children = [
		E('h3', {}, _('Current Status')),
		E('table', { 'class': 'table' }, [ E('tbody', {}, rows) ]),
		E('div', { 'style': 'margin-top:1em' }, [
			E('button', {
				'class': 'btn cbi-button cbi-button-neutral',
				'click': function(ev) {
					ev.preventDefault();
					window.location.reload();
				}
			}, _('Refresh status'))
		])
	];

	if (zoneRows.length) {
		children.push(E('details', { 'style': 'margin-top:1em' }, [
			E('summary', {}, _('Thermal zones')),
			E('table', { 'class': 'table' }, [
				E('thead', {}, E('tr', { 'class': 'tr' }, [
					E('th', { 'class': 'th left' }, _('Type')),
					E('th', { 'class': 'th left' }, _('Zone')),
					E('th', { 'class': 'th left' }, _('Temperature'))
				])),
				E('tbody', {}, zoneRows)
			])
		]));
	}

	return E('div', { 'class': 'cbi-section' }, children);
}

function siblingInt(opt, section_id, name) {
	var opts = opt.map.lookupOption(name, section_id);
	if (!opts || !opts[0])
		return NaN;
	return parseInt(opts[0].formvalue(section_id), 10);
}

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('fancontrol'),
			execJson(['status']),
			execJson(['zones'])
		]);
	},

	render: function(data) {
		var status = data[1] || {};
		var zones = Array.isArray(data[2]) ? data[2] : [];
		var curZone = uci.get('fancontrol', 'main', 'zone') || 'auto';
		var m, s, o;

		m = new form.Map('fancontrol', _('Fan Control'),
			_('Automatic multi-speed PWM fan control with temperature thresholds, hysteresis, manual override and sensor fail-safe.'));

		/* Live status section */
		s = m.section(form.NamedSection);
		s.anonymous = true;
		s.render = function() {
			return renderStatus(status, zones);
		};

		/* Settings */
		s = m.section(form.TypedSection, 'fancontrol', _('Fan Control Settings'));
		s.anonymous = true;
		s.addremove = false;

		o = s.option(form.Flag, 'enabled', _('Enable temperature control'),
			_('When disabled, the fan is forced to full speed for safety.'));
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.ListValue, 'mode', _('Control mode'));
		o.value('auto', _('Automatic (temperature tiers)'));
		o.value('manual', _('Manual fixed speed'));
		o.default = 'auto';
		o.rmempty = false;

		o = s.option(form.ListValue, 'manual_level', _('Manual speed'),
			_('Used only in manual mode. This is also handy to test fan wiring and PWM levels.'));
		o.value('off', _('Off (uses the off PWM duty)'));
		o.value('low', _('Low speed'));
		o.value('medium', _('Medium speed'));
		o.value('high', _('High speed'));
		o.default = 'off';
		o.depends('mode', 'manual');
		o.rmempty = false;

		o = s.option(form.ListValue, 'zone', _('Temperature sensor'),
			_('Select the thermal zone that drives the fan, or use the hottest sensor automatically.'));
		o.value('auto', _('Auto (hottest sensor)'));
		var seen = { auto: true };
		zones.forEach(function(z) {
			var label = (z.type || _('Unknown')) + ' [' + z.path.split('/').pop() + ']';
			if (z.temp_mc != null)
				label += ' - ' + formatTemp(z.temp_mc);
			o.value(z.path, label);
			seen[z.path] = true;
		});
		if (!seen[curZone])
			o.value(curZone, curZone + ' ' + _('(not found)'));
		o.default = 'auto';
		o.rmempty = false;

		o = s.option(form.Value, 'temp_low', _('Low speed start temperature (°C)'),
			_('Below this temperature the fan is off. Thresholds must increase.'));
		o.datatype = 'range(0,120)';
		o.default = '45';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[0-9]+$/.test(value))
				return _('Enter a whole number.');
			var med = siblingInt(this, section_id, 'temp_med');
			if (!isNaN(med) && parseInt(value, 10) >= med)
				return _('Low temperature threshold must be lower than medium threshold.');
			return true;
		};

		o = s.option(form.Value, 'temp_med', _('Medium speed start temperature (°C)'));
		o.datatype = 'range(0,120)';
		o.default = '52';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[0-9]+$/.test(value))
				return _('Enter a whole number.');
			var low = siblingInt(this, section_id, 'temp_low');
			var high = siblingInt(this, section_id, 'temp_high');
			if (!isNaN(low) && parseInt(value, 10) <= low)
				return _('Medium temperature threshold must be higher than low threshold.');
			if (!isNaN(high) && parseInt(value, 10) >= high)
				return _('Medium temperature threshold must be lower than high threshold.');
			return true;
		};

		o = s.option(form.Value, 'temp_high', _('High speed start temperature (°C)'));
		o.datatype = 'range(0,120)';
		o.default = '60';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[0-9]+$/.test(value))
				return _('Enter a whole number.');
			var med = siblingInt(this, section_id, 'temp_med');
			if (!isNaN(med) && parseInt(value, 10) <= med)
				return _('High temperature threshold must be higher than medium threshold.');
			return true;
		};

		o = s.option(form.Value, 'hysteresis', _('Hysteresis (°C)'),
			_('When cooling down, the fan steps down one level only after the temperature drops this many degrees below the current tier threshold.'));
		o.datatype = 'range(0,20)';
		o.default = '3';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			return /^[0-9]+$/.test(value) ? true : _('Enter a whole number.');
		};

		o = s.option(form.Value, 'pwm_low', _('Low speed PWM (0-255)'),
			_('PWM duty: 255 is 100%. Low must not exceed medium, and medium must not exceed high.'));
		o.datatype = 'range(1,255)';
		o.default = '100';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[0-9]+$/.test(value))
				return _('Enter a whole number.');
			var med = siblingInt(this, section_id, 'pwm_med');
			if (!isNaN(med) && parseInt(value, 10) > med)
				return _('Low PWM must not exceed medium PWM.');
			return true;
		};

		o = s.option(form.Value, 'pwm_med', _('Medium speed PWM (0-255)'));
		o.datatype = 'range(1,255)';
		o.default = '170';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[0-9]+$/.test(value))
				return _('Enter a whole number.');
			var low = siblingInt(this, section_id, 'pwm_low');
			var high = siblingInt(this, section_id, 'pwm_high');
			if (!isNaN(low) && parseInt(value, 10) < low)
				return _('Medium PWM must not be lower than low PWM.');
			if (!isNaN(high) && parseInt(value, 10) > high)
				return _('Medium PWM must not exceed high PWM.');
			return true;
		};

		o = s.option(form.Value, 'pwm_high', _('High speed PWM (0-255)'));
		o.datatype = 'range(1,255)';
		o.default = '255';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[0-9]+$/.test(value))
				return _('Enter a whole number.');
			var med = siblingInt(this, section_id, 'pwm_med');
			if (!isNaN(med) && parseInt(value, 10) < med)
				return _('High PWM must not be lower than medium PWM.');
			return true;
		};

		o = s.option(form.Value, 'pwm_off', _('Off state PWM duty (0-255)'),
			_('Duty written when the fan should stop. Keep this at 1 on NewBeePi A7: writing 0 makes the pwm-fan driver switch the PWM channel off, the RK3576 PWMv4 driver keeps the pin at its last level and the fan then runs at full speed.'));
		o.datatype = 'range(0,255)';
		o.default = '1';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!/^[0-9]+$/.test(value))
				return _('Enter a whole number.');
			var low = siblingInt(this, section_id, 'pwm_low');
			if (!isNaN(low) && parseInt(value, 10) > low)
				return _('Off PWM must not exceed low PWM.');
			return true;
		};

		o = s.option(form.ListValue, 'pwm_enable', _('PWM channel mode (pwm1_enable)'),
			_('Mode 2 keeps the PWM output enabled at all times and is required on NewBeePi A7. Mode 1 lets the driver disable the channel when the duty is 0, which leaves the pin at its last level (fan runs at full speed).'));
		o.value('2', _('2 - keep PWM output enabled (recommended)'));
		o.value('1', _('1 - allow driver to disable the channel at duty 0'));
		o.value('0', _('0 - PWM hard off'));
		o.value('3', _('3 - disable PWM and regulator'));
		o.default = '2';
		o.rmempty = false;

		o = s.option(form.Value, 'write_retries', _('Write retries'),
			_('How often a PWM write is retried before it is reported as an error (1-5).'));
		o.datatype = 'range(1,5)';
		o.default = '3';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			return /^[0-9]+$/.test(value) ? true : _('Enter a whole number.');
		};

		o = s.option(form.Flag, 'invert', _('Invert PWM output'),
			_('Only enable this if a higher duty makes the fan slower. On NewBeePi A7 leave it disabled and use the off PWM duty plus PWM channel mode 2 instead.'));
		o.default = '0';
		o.rmempty = false;

		o = s.option(form.Value, 'interval', _('Polling interval (seconds)'),
			_('How often the temperature is checked (1-60 seconds).'));
		o.datatype = 'range(1,60)';
		o.default = '2';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			return /^[0-9]+$/.test(value) ? true : _('Enter a whole number.');
		};

		/* Hint section */
		s = m.section(form.NamedSection);
		s.anonymous = true;
		s.render = function() {
			return E('div', { 'class': 'cbi-section' }, [
				E('p', { 'class': 'text-muted' }, _('Tip: switch to manual mode to test Off/Low/Medium/High levels. The "Off" level writes the off PWM duty (default 1) and keeps the PWM channel enabled, because writing 0 on this board makes the fan run at full speed.')),
				E('p', { 'class': 'text-muted' }, _('If the temperature sensor fails or becomes unreadable, the fan automatically switches to full speed as a fail-safe.'))
			]);
		};

		return m.render();
	},

	handleSaveApply: function(ev, mode) {
		var Fn = L.bind(function() {
			fs.exec('/etc/init.d/fancontrol', [ 'reload' ]).catch(function() {});
			document.removeEventListener('uci-applied', Fn);
		});
		document.addEventListener('uci-applied', Fn);
		return this.super('handleSaveApply', [ ev, mode ]);
	}
});
