import { Button } from '@/components/ui/button';
import { Form, Input } from '@/components/ui/form';

import { ticketsEmailInputSchema } from '../api/get-tickets';

type TicketsEmailFormProps = {
  /** The email whose tickets are on screen. */
  email: string;
  onSubmit: (email: string) => void;
};

/**
 * Tickets belong to an email rather than to a signed-in session, so the page
 * asks for one before it can show anything.
 */
export const TicketsEmailForm = ({
  email,
  onSubmit,
}: TicketsEmailFormProps) => {
  return (
    <Form
      onSubmit={(values) => onSubmit(values.email)}
      schema={ticketsEmailInputSchema}
      options={{ defaultValues: { email } }}
      className="flex flex-col gap-3 sm:flex-row sm:items-start"
    >
      {({ register, formState }) => (
        <>
          <div className="sm:w-80">
            <Input
              type="email"
              label="Email address"
              autoComplete="email"
              error={formState.errors['email']}
              registration={register('email')}
            />
          </div>
          <Button type="submit" className="sm:mt-6">
            Show tickets
          </Button>
        </>
      )}
    </Form>
  );
};
