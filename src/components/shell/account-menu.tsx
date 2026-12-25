import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { accountQuery } from "@/features/account/api/account";
import { useSignIn } from "@/features/account/components/sign-in-dialog";
import { LatePart } from "@/lib/early-clicks";
import { lazyPart } from "@/lib/lazy-part";

const { Part: SignedInMenu } = lazyPart(
  async () => {
    const { SignedInMenu: component } = await import("./signed-in-menu");

    return component;
  },
  {
    fallback: (retry) => (
      <Button onClick={retry} variant="outline">
        Account
      </Button>
    ),
  }
);

export const AccountMenu = () => {
  const { askToSignIn } = useSignIn();
  const { data } = useQuery(accountQuery());

  if (data?.isSignedIn === true) {
    return (
      <LatePart>
        <SignedInMenu />
      </LatePart>
    );
  }

  return (
    <Button
      onClick={() => {
        askToSignIn("signed_out");
      }}
      variant="outline"
    >
      Sign in
    </Button>
  );
};
