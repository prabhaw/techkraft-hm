import { Wallet } from 'lucide-react';

import type { UserProfile } from '@/shared/api/types.gen';
import { formatUSD } from '@/utils/format';

type EntryProps = {
  label: string;
  value: string;
};

const Entry = ({ label, value }: EntryProps) => (
  <div className="p-4 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
    <dt className="text-sm font-medium text-gray-500">{label}</dt>
    <dd className="mt-1 break-words text-sm text-gray-900 sm:col-span-2 sm:mt-0">
      {value}
    </dd>
  </div>
);

type UserProfileCardProps = {
  user: UserProfile;
};

export const UserProfileCard = ({ user }: UserProfileCardProps) => {
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');

  return (
    <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
      <div className="border-b px-4 py-5 sm:px-6">
        <h2 className="text-lg font-medium text-gray-900">
          {fullName || user.email}
        </h2>
        {fullName && <p className="mt-1 text-sm text-gray-500">{user.email}</p>}
      </div>

      {/* The prepaid wallet is what every booking charges, so it leads the
          profile — cancellations put the price straight back into it. */}
      <div className="flex items-center gap-4 border-b border-gray-100 bg-blue-50 px-4 py-5 sm:px-6">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-100">
          <Wallet className="size-5 text-blue-700" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-medium text-blue-900">Wallet balance</p>
          <p className="text-2xl font-semibold text-blue-900">
            {formatUSD(user.walletBalance)}{' '}
            <span className="text-sm font-normal text-blue-700">USD</span>
          </p>
        </div>
      </div>

      <dl className="divide-y">
        <Entry label="First name" value={user.firstName || 'Not set'} />
        <Entry label="Email address" value={user.email} />
      </dl>

      <p className="border-t p-4 text-xs text-gray-500 sm:px-6">
        Booking a ticket charges this wallet; cancelling one refunds the price
        you paid for it.
      </p>
    </div>
  );
};
