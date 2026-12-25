import { Link, useRouter } from "@tanstack/react-router";
import { CloudOffIcon, SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

const Missing = ({
  children,
  description,
  title,
}: {
  children?: ReactNode;
  description: string;
  title: string;
}) => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <SearchXIcon />
      </EmptyMedia>
      <EmptyTitle>
        <h1>{title}</h1>
      </EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    <EmptyContent className="flex-row flex-wrap justify-center">
      {children}
      <Button
        render={<Link to="/courses" />}
        variant={children === undefined ? "default" : "outline"}
      >
        Browse courses
      </Button>
    </EmptyContent>
  </Empty>
);

export const NotFoundPage = () => (
  <Missing
    description="The link may be old or mistyped."
    title="This page doesn't exist"
  />
);

export const SharedNotFoundPage = () => (
  <Missing
    description="The link may be mistyped, or its owner turned it off."
    title="This schedule isn't shared"
  />
);

export const ErrorPage = () => {
  const router = useRouter();

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CloudOffIcon />
        </EmptyMedia>
        <EmptyTitle>This page didn&apos;t load</EmptyTitle>
        <EmptyDescription>
          Something went wrong on our side. Your schedules are safe.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          onClick={() => {
            void router.invalidate();
          }}
        >
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
};
