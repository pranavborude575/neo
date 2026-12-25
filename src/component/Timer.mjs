import Component from './Base.mjs';
import NeoArray  from '../util/Array.mjs';

/**
 * @summary A countdown with a ring and a time readout, for which the user types a duration and presses play.
 *
 * `duration` takes `'10m'`, `'30s'` or milliseconds, and a click on a running timer stops and resets it. It fires no
 * event when the time is up.
 * @class Neo.component.Timer
 * @extends Neo.component.Base
 */
class Timer extends Component {
    static config = {
        /**
         * @member {String} className='Neo.component.Timer'
         * @protected
         */
        className: 'Neo.component.Timer',
        /**
         * @member {String} ntype='timer'
         * @protected
         */
        ntype: 'timer',
        /**
         * CSS selectors to apply to the root level node of this component
         * @member {String[]} baseCls=['timer']
         */
        baseCls: ['neo-timer'],
        /**
         * End color of the circle. If not set, it uses the css default
         * @member {Number|String} colorEnd_=null
         * @reactive
         */
        colorEnd_: null,
        /**
         * Start color of the circle. If not set, it uses the css default
         * @member {Number|String} colorStart_=null
         * @reactive
         */
        colorStart_: null,
        /**
         * Start time. This might be '5m', '30s' or milliseconds as number
         * @member {Number|String} duration_='5m'
         * @reactive
         */
        duration_: '10m',
        /**
         * Defines height and min-width. This can be a number in px or a string.
         * @member {Number|String} dimensions_='6rem'
         * @reactive
         */
        dimensions_: '8em',
        /**
         * The vdom markup for this component.
         * @member {Object} vdom={}
         */
        vdom:
        {cn: [
            {cls: 'countdown', cn: [
                {tag: 'svg', cls: 'clock', viewBox: '-50 -50 100 100', strokeWidth: '10', cn: [
                    {tag: 'circle', r: 45},
                    {tag: 'circle', r: 45, pathLength: 1}
                ]},
                {cls: ['flip-card'], cn : [
                    {cls: 'flip-card-inner enter-mask', cn : [
                        {cls: 'flip-card-front', cn : [
                            {tag: 'input', 'aria-label': 'Timer duration', cls: 'enter-time'},
                            {tag: 'button', 'aria-label': 'Start timer', cls: 'fa fa-play', type: 'button'}
                        ]},
                        {cls: 'flip-card-back', cn : [
                            {cls: 'runner', text: '00:00'}
                        ]}
                    ]}
                ]}
            ]}
        ]}
    }

    /**
     * Helper to keep running smooth at minimum cost. Per-instance state: a mutable
     * object in static config would be shared across all Timer instances.
     * @member {Object}      timer={}
     * @member {Number|null} timer.currentSecond =null // run only once per second
     * @member {Number|null} timer.intervalId    =null // setInterval id
     * @member {Boolean}     timer.running       =false// keeps track if timer/entry is up
     * @member {Number|null} timer.startTime     =null // calc the current progress
     */
    timer = {
        currentSecond: null,
        intervalId   : null,
        running      : false,
        startTime    : null
    }

    /**
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.addDomListeners([
            {click   : me.onTimerClick,   delegate: 'flip-card-back'},
            {click   : me.onTimerClick,   delegate: 'fa fa-play'},
            {input   : me.onTimerInput,   delegate: 'enter-time'},
            {focusout: me.onTimerInput,   delegate: 'enter-time'},
            {keydown : me.onFieldKeyDown, delegate: 'enter-time'}
        ])
    }

    /**
     * Triggered after the dimensions config got changed
     * @param {Number|String} value
     * @param {Number|String} oldValue
     * @protected
     */
    afterSetDimensions(value, oldValue) {
        if (typeof value === 'number') {
            value = value + 'px'
        }

        this.updateProperties({dimensions: value})
    }

    /**
     * Triggered after the colorStart config got changed
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetColorStart(value, oldValue) {
        value && this.updateProperties({colorStart: value})
    }

    /**
     * Triggered after the colorEnd config got changed
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetColorEnd(value, oldValue) {
        value && this.updateProperties({colorEnd: value})
    }

    /**
     * @summary Normalize a positive duration to milliseconds before changing the input or progress style.
     * @param {Number|String} value
     * @param {Number|String} oldValue
     * @returns {Number}
     * @protected
     */
    beforeSetDuration(value, oldValue) {
        let me           = this,
            displayValue = value;

        if (typeof value === 'string') {
            value = value.trim();

            let durationType = value.at(-1);

            if (durationType === 'm') {
                value = Number(value.slice(0, -1)) * 60 * 1000
            } else if (durationType === 's') {
                value = Number(value.slice(0, -1)) * 1000
            } else {
                value = Number(value)
            }
        }

        if (!Number.isFinite(value) || value <= 0) {
            return oldValue
        }

        me.updateInputField(displayValue);
        me.updateProperties({full: value});

        return value
    }

    /**
     * @summary Commit a pending non-empty input once, leaving the configured duration alone when no edit was made.
     */
    commitTimerEntry() {
        let me = this;

        if (me.timer.entry?.trim()) {
            me.duration = me.timer.entry
        }

        delete me.timer.entry
    }

    /**
     * Clear a running interval before teardown, so no tick fires against a destroyed component
     * @param {Boolean} updateParentVdom=false
     * @param {Boolean} silent=false
     */
    destroy(updateParentVdom=false, silent=false) {
        let me = this;

        if (me.timer?.intervalId) {
            clearInterval(me.timer.intervalId);
            delete me.timer.intervalId
        }

        if (me.timer) {
            me.timer.running = false
        }

        super.destroy(updateParentVdom, silent)
    }

    /**
     * @summary Commit a pending edit and toggle the timer on Enter.
     * @param {Object} data
     */
    onFieldKeyDown(data) {
        let me = this;

        if (data.key === 'Enter') {
            me.commitTimerEntry();
            me.onTimerClick()
        }
    }

    /**
     * @summary Start only a valid countdown, or stop and reset the currently running timer.
     */
    onTimerClick() {
        let me = this;

        // If the timer is running, stop and clear it
        if (me.timer.intervalId) {
            me.toggleTimer(false);
            me.resetTimer()
        } else if (Number.isFinite(me.duration) && me.duration > 0) {
            // prepare
            me.timer.startTime = new Date().getTime();

            me.timer.intervalId = setInterval(() => {
                if (me.isDestroyed || me.isDestroying) {
                    clearInterval(me.timer.intervalId);
                    delete me.timer.intervalId;
                    return
                }

                let startTime   = me.timer.startTime,
                      curTime   = new Date().getTime(),
                      totalTime = me.duration,
                      endTime   = startTime + totalTime;

                if (curTime > endTime) {
                    me.toggleTimer(false);
                    me.resetTimer()
                } else {
                    let milliseconds  = endTime - curTime,
                          secondsLeft = Math.floor(milliseconds / 1000);
                    let secondsNow = secondsLeft % 60,
                        minutesNow = Math.floor(secondsLeft / 60)

                    // Ensure this does not run 10 times a second
                    if (secondsNow !== me.timer.currentSecond) {
                        me.timer.currentSecond = secondsNow;

                        secondsNow = secondsNow.toString().padStart(2, '0');
                        minutesNow = minutesNow.toString().padStart(2, '0');

                        me.updateTimer(`${minutesNow}:${secondsNow}`);
                        me.updateProperties({current: milliseconds});
                        me.toggleTimer(true)
                    }
                }
            }, 100)
        }
    }

    /**
     * @summary Stage input events, including an empty edit, and commit pending text on focusout.
     * @param {Object} data
     */
    onTimerInput(data) {
        let me = this;

        if (typeof data.value === 'string') {
            me.timer.entry = data.value
        } else {
            me.commitTimerEntry()
        }
    }

    /**
     * @summary Reset the timer, its interval and tick state so the next run starts fresh.
     */
    resetTimer() {
        let me = this;

        me.updateProperties({current: ''});
        me.updateTimer('00:00');

        clearInterval(me.timer.intervalId);
        delete me.timer.intervalId;
        me.toggleTimer(false);
        me.timer.currentSecond = null;
        me.timer.running       = false;
        me.timer.startTime     = null
    }

    /**
     * Flip over the timer face
     * @param {Boolean} doShow
     */
    toggleTimer(doShow) {
        let me = this;

        if (me.timer.running === doShow) return;

        let flipCard = me.vdom.cn[0].cn[1];

        me.timer.running = doShow;

        flipCard.cls = flipCard.cls || [];

        NeoArray[doShow ? 'add' : 'remove'](flipCard.cls, 'turn');
        me.update()
    }

    /**
     * Write to the input field
     * @param {String} value
     */
    updateInputField(value) {
        let me         = this,
            inputField = me.vdom.cn[0].cn[1].cn[0].cn[0].cn[0];

        inputField.value = value;
    }

    /**
     * Update the timer, typically once per second
     * @param {String} value
     */
    updateTimer(value) {
        let me    = this,
            timer = me.vdom.cn[0].cn[1].cn[0].cn[1].cn[0];

        timer.text = value;
        me.update()
    }

    /**
     * Update the css properties
     * - current amount of seconds left
     * - full amount of time
     * - size of the timer
     * @param {Object} properties
     */
    updateProperties(properties) {
        let {style} = this;

        if (properties.current !== undefined) {
            style['--neo-timer-current'] = `${properties.current}!important`
        }
        if (properties.full !== undefined) {
            style['--neo-timer-full'] = `${properties.full}!important`
        }
        if (properties.colorEnd !== undefined) {
            style['--neo-timer-color-end'] = `${properties.colorEnd}!important`
        }
        if (properties.colorStart !== undefined) {
            style['--neo-timer-color-start'] = `${properties.colorStart}!important`
        }
        if (properties.dimensions !== undefined) {
            style['--neo-timer-dimension'] = `${properties.dimensions}!important`
        }

        this.style = style
    }
}

export default Neo.setupClass(Timer);
