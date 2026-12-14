import type { UserProfile } from '@/shared/api/types.gen';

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

      <dl className="divide-y">
        <Entry label="First name" value={user.firstName || 'Not set'} />
        <Entry label="Email address" value={user.email} />
      </dl>
    </div>
  );
};
