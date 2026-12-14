import * as React from 'react';

type SeatHoldTimerProps = {
  /** When the hold expires, as an ISO string. */
  expiresAt: string;
  /** Called every second the hold is gone — the UI clears the selection. */
  onExpire: () => void;
};

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * Countdown of the checkout hold: the selected seats are reserved until the
 * timer runs out, then the selection is dropped and the seats are free again.
 */
export const SeatHoldTimer = ({ expiresAt, onExpire }: SeatHoldTimerProps) => {
  const expiryMs = React.useMemo(
    () => new Date(expiresAt).getTime(),
    [expiresAt],
  );
  const [remainingMs, setRemainingMs] = React.useState(() =>
    Math.max(0, expiryMs - Date.now()),
  );

  React.useEffect(() => {
    setRemainingMs(Math.max(0, expiryMs - Date.now()));

    const tick = () => {
      const next = Math.max(0, expiryMs - Date.now());
      setRemainingMs(next);

      if (next === 0) {
        onExpire();
      }
    };

    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
    // The caller must memoize onExpire to avoid resetting the timer.
  }, [expiryMs, onExpire]);

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const urgent = totalSeconds <= 30;

  return (
    <p
      role="status"
      className={`text-sm font-medium ${urgent ? 'text-orange-600' : 'text-gray-600'}`}
    >
      {remainingMs === 0
        ? 'Your seat hold expired — the selection was released.'
        : `Seats held for ${pad(Math.floor(totalSeconds / 60))}:${pad(totalSeconds % 60)} — book before the timer runs out.`}
    </p>
  );
};
