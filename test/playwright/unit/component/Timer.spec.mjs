import {setup} from '../../setup.mjs';

const appName = 'TimerUnitTest';

setup({
    neoConfig: {
        allowVdomUpdatesInTests: true,
        useDomApiRenderer      : true
    },
    appConfig: {
        name: appName
    }
});

import {test, expect} from '@playwright/test';
import Neo            from '../../../../src/Neo.mjs';
import * as core      from '../../../../src/core/_export.mjs';
import Timer          from '../../../../src/component/Timer.mjs';

function findNode(node, predicate) {
    if (!node || typeof node !== 'object') {
        return null
    }

    if (predicate(node)) {
        return node
    }

    for (const child of node.cn || []) {
        const found = findNode(child, predicate);

        if (found) {
            return found
        }
    }

    return null
}

test.describe('Neo.component.Timer', () => {
    test('parses minute, second and numeric durations', () => {
        const timer = Neo.create(Timer, {appName});

        try {
            timer.duration = '2m';
            expect(timer.duration).toBe(120000);

            timer.duration = '30s';
            expect(timer.duration).toBe(30000);

            timer.duration = 45000;
            expect(timer.duration).toBe(45000)
        } finally {
            timer.destroy()
        }
    });

    test('normalizes numeric strings and trimmed unit strings to milliseconds', () => {
        const timer = Neo.create(Timer, {appName});

        try {
            for (const [input, expected] of [['5000', 5000], [' 30 ', 30], [' 1.5m ', 90000], [' 2.5s ', 2500]]) {
                timer.duration = input;
                expect(timer.duration).toBe(expected);
                expect(timer.style['--neo-timer-full']).toBe(expected + '!important')
            }
        } finally {
            timer.destroy()
        }
    });

    test('invalid durations preserve the previous config, input and full duration style', () => {
        const timer = Neo.create(Timer, {appName});

        try {
            timer.duration = '25s';

            const input = findNode(timer.vdom, node => node.tag === 'input');

            for (const invalid of [undefined, null, '', ' ', 'abc', 'xm', 's', '0', NaN, Infinity, -100, false]) {
                timer.duration = invalid;
                expect(timer.duration, String(invalid)).toBe(25000);
                expect(input.value, String(invalid)).toBe('25s');
                expect(timer.style['--neo-timer-full'], String(invalid)).toBe('25000!important')
            }
        } finally {
            timer.destroy()
        }
    });

    test('an invalid initial duration cannot start a countdown', () => {
        const timer = Neo.create(Timer, {appName, duration: 'xm'});

        try {
            timer.onTimerClick();
            expect(timer.timer.intervalId).toBeNull();
            expect(timer.timer.startTime).toBeNull();
            expect(timer.timer.running).toBe(false)
        } finally {
            timer.destroy()
        }
    });

    test('Enter and focusout without editing preserve the active duration and input', () => {
        const timer = Neo.create(Timer, {appName});

        try {
            timer.duration = '25s';

            const input = findNode(timer.vdom, node => node.tag === 'input');

            timer.onTimerInput({});
            expect(timer.duration).toBe(25000);
            expect(input.value).toBe('25s');

            timer.onFieldKeyDown({key: 'Enter'});
            expect(timer.duration).toBe(25000);
            expect(input.value).toBe('25s');
            expect(timer.timer.intervalId).toBeTruthy()
        } finally {
            timer.destroy()
        }
    });

    test('commits staged numeric input once and does not reuse a cleared entry', () => {
        const timer = Neo.create(Timer, {appName});

        try {
            timer.onTimerInput({value: '5000'});
            timer.onFieldKeyDown({key: 'Enter'});
            expect(timer.duration).toBe(5000);
            expect(timer.timer.intervalId).toBeTruthy();
            timer.resetTimer();

            timer.duration = '20s';
            timer.onTimerInput({});
            expect(timer.duration).toBe(20000);

            timer.onTimerInput({value: '30s'});
            timer.onTimerInput({value: ''});
            timer.onTimerInput({});
            expect(timer.duration).toBe(20000)
        } finally {
            timer.destroy()
        }
    });

    test('reset clears the previous tick and start time', () => {
        const timer = Neo.create(Timer, {appName});

        try {
            timer.onTimerClick();
            timer.timer.currentSecond = 12;
            expect(timer.timer.startTime).not.toBeNull();

            timer.resetTimer();
            expect(timer.timer.currentSecond).toBeNull();
            expect(timer.timer.startTime).toBeNull()
        } finally {
            timer.destroy()
        }
    });

    test('keeps running state on timer.running across toggle and reset', () => {
        const timer = Neo.create(Timer, {appName});

        try {
            const flipCard = findNode(timer.vdom, node => (node.cls || []).includes('flip-card'));

            timer.toggleTimer(true);
            expect(timer.timer.running).toBe(true);
            expect(flipCard.cls).toContain('turn');

            timer.toggleTimer(false);
            expect(timer.timer.running).toBe(false);
            expect(flipCard.cls).not.toContain('turn');

            timer.toggleTimer(true);
            timer.resetTimer();
            expect(timer.timer.running).toBe(false);
            expect(flipCard.cls).not.toContain('turn')
        } finally {
            timer.destroy()
        }
    });

    test('timer state is per-instance, not shared across timers', () => {
        const
            t1 = Neo.create(Timer, {appName}),
            t2 = Neo.create(Timer, {appName});

        try {
            expect(t1.timer).not.toBe(t2.timer)
        } finally {
            t1.destroy();
            t2.destroy()
        }
    });

    test('destroying a running timer clears its interval', async () => {
        const timer = Neo.create(Timer, {appName});

        timer.duration = '10m';
        timer.onTimerClick();

        expect(timer.timer.intervalId).toBeTruthy();

        let   ticks               = 0;
        const originalUpdateTimer = timer.updateTimer.bind(timer);
        timer.updateTimer = (...args) => { ticks++; return originalUpdateTimer(...args) };

        timer.destroy();

        await new Promise(resolve => setTimeout(resolve, 350));

        expect(ticks).toBe(0)
    });

    test('exposes accessible names for the duration input and play button', () => {
        const timer = Neo.create(Timer, {appName});

        try {
            const
                input  = findNode(timer.vdom, node => node.tag === 'input'),
                button = findNode(timer.vdom, node => node.tag === 'button');

            expect(input['aria-label']).toBe('Timer duration');
            expect(button['aria-label']).toBe('Start timer');
            expect(button.type).toBe('button')
        } finally {
            timer.destroy()
        }
    });
});
