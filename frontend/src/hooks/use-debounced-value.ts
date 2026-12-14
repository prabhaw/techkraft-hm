import * as React from 'react';

/**
 * The value after it has stayed unchanged for `delay` milliseconds. Used to
 * keep typing from firing a request on every keystroke.
 */
export const useDebouncedValue = <T>(value: T, delay: number): T => {
  const [debouncedValue, setDebouncedValue] = React.useState(value);

  React.useEffect(() => {
    const timeout = setTimeout(() => setDebouncedValue(value), delay);

    return () => clearTimeout(timeout);
  }, [value, delay]);

  return debouncedValue;
};
