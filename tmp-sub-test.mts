import { resolveAccessState, resolveSubscriptionStatus, TRIAL_DURATION_MS } from './lib/engine/subscription.ts';

const now = Date.UTC(2026, 11, 10);
const iso = (ms: number) => new Date(ms).toISOString();
const base = { isDeveloper: false, subscriptionStatus: 'trial' as const, deviceTrialBlocked: false, now };
const show = (n: string, v: unknown) => console.log(n, JSON.stringify(v));

show('dev', resolveAccessState({ ...base, isDeveloper: true, subscriptionStatus: 'expired', trialStartedAt: iso(now - 99 * 864e5) }));
show('active-old', resolveAccessState({ ...base, subscriptionStatus: 'active', trialStartedAt: iso(now - 99 * 864e5) }));
show('trial-day1', resolveAccessState({ ...base, trialStartedAt: iso(now - 1000) }));
show('trial-6.5d', resolveAccessState({ ...base, trialStartedAt: iso(now - 6.5 * 864e5) }));
show('trial-exact7d', resolveAccessState({ ...base, trialStartedAt: iso(now - TRIAL_DURATION_MS) }));
show('trial-7d+1s', resolveAccessState({ ...base, trialStartedAt: iso(now - TRIAL_DURATION_MS - 1000) }));
show('device-blocked', resolveAccessState({ ...base, trialStartedAt: iso(now), deviceTrialBlocked: true }));
show('device-blocked-active', resolveAccessState({ ...base, subscriptionStatus: 'active', deviceTrialBlocked: true, trialStartedAt: null }));
show('expired-sticky', resolveSubscriptionStatus({ subscriptionStatus: 'expired', trialStartedAt: iso(now), now }));
show('guest', resolveAccessState({ ...base, trialStartedAt: null }));
