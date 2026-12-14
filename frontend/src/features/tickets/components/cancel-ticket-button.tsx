import { Button } from '@/components/ui/button';
import { ConfirmationDialog } from '@/components/ui/dialog';
import { useNotifications } from '@/components/ui/notifications';
import type { Ticket } from '@/shared/api/types.gen';
import { formatSeat } from '@/utils/format';

import { useCancelTicket } from '../api/cancel-ticket';

type CancelTicketButtonProps = {
  ticket: Ticket;
  email: string;
};

export const CancelTicketButton = ({
  ticket,
  email,
}: CancelTicketButtonProps) => {
  const { addNotification } = useNotifications();
  const cancelTicket = useCancelTicket({
    mutationConfig: {
      onSuccess: () => {
        addNotification({
          type: 'success',
          title: 'Ticket cancelled',
          message: `${formatSeat(ticket.seat)} is free again.`,
        });
      },
      onError: (error) => {
        addNotification({
          type: 'error',
          title: 'Could not cancel the ticket',
          message: error.message,
        });
      },
    },
  });

  return (
    <ConfirmationDialog
      icon="danger"
      title="Cancel this ticket?"
      body={`${formatSeat(ticket.seat)} will be free again for this showtime. This cannot be undone.`}
      triggerButton={
        <Button variant="outline" size="sm">
          Cancel ticket
        </Button>
      }
      confirmButton={
        <Button
          variant="destructive"
          size="sm"
          isLoading={cancelTicket.isPending}
          disabled={cancelTicket.isPending}
          onClick={() => cancelTicket.mutate({ ticketId: ticket.id, email })}
        >
          Yes, cancel
        </Button>
      }
      isDone={cancelTicket.isSuccess}
    />
  );
};
