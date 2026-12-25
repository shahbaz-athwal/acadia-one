import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export interface NameRequest {
  readonly initial: string;
  readonly onSave: (name: string) => void;
  readonly submitLabel: string;
  readonly title: string;
}

const NameForm = ({
  onClose,
  request,
}: {
  onClose: () => void;
  request: NameRequest;
}) => {
  const [name, setName] = useState(request.initial);

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        request.onSave(name.trim());
        onClose();
      }}
    >
      <DialogHeader>
        <DialogTitle>{request.title}</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <Input
          aria-label="Schedule name"
          autoFocus
          maxLength={60}
          onChange={(event) => {
            setName(event.target.value);
          }}
          value={name}
        />
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button disabled={name.trim() === ""} type="submit">
          {request.submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
};

export const NameDialog = ({
  onClose,
  request,
}: {
  onClose: () => void;
  request: NameRequest | null;
}) => (
  <Dialog
    onOpenChange={(open) => {
      if (!open) {
        onClose();
      }
    }}
    open={request !== null}
  >
    <DialogContent className="sm:max-w-sm">
      {request ? <NameForm onClose={onClose} request={request} /> : null}
    </DialogContent>
  </Dialog>
);
