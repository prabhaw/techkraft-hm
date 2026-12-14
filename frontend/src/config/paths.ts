const authHref = (
  path: string,
  redirectTo?: string | null,
  email?: string | null,
) => {
  const params = new URLSearchParams();

  if (redirectTo) params.set('redirectTo', redirectTo);
  if (email) params.set('email', email);

  const query = params.toString();

  return `${path}${query ? `?${query}` : ''}`;
};

export const paths = {
  home: {
    path: '/',
    getHref: () => '/',
  },

  auth: {
    login: {
      path: '/auth/login',
      getHref: (redirectTo?: string | null, email?: string | null) =>
        authHref('/auth/login', redirectTo, email),
    },
    register: {
      path: '/auth/register',
      getHref: (redirectTo?: string | null, email?: string | null) =>
        authHref('/auth/register', redirectTo, email),
    },
  },

  concert: {
    path: '/concerts/:concertId',
    getHref: (id: string) => `/concerts/${id}`,
  },

  tickets: {
    path: '/tickets',
    getHref: (email?: string) =>
      `/tickets${email ? `?email=${encodeURIComponent(email)}` : ''}`,
  },

  users: {
    path: '/users',
    getHref: () => '/users',
  },
} as const;
