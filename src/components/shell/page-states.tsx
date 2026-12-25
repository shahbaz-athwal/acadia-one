import { Link, useParams, useRouter } from "@tanstack/react-router";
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

const MAX_CODE = 20;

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

export const InstructorNotFoundPage = () => (
  <Missing
    description="They may no longer be in the catalog, or the link is mistyped."
    title="This instructor isn't here"
  />
);

export const SharedNotFoundPage = () => (
  <Missing
    description="The link may be mistyped, or its owner turned it off."
    title="This schedule isn't shared"
  />
);

/** For an address with a course code in it, which is worth searching for. */
export const CourseNotFoundPage = () => {
  const { code } = useParams({ from: "/_app/courses/$code" });
  const shown = code.toUpperCase().slice(0, MAX_CODE);

  return (
    <Missing
      description="It may have been retired or renumbered, or the code is mistyped."
      title={`There is no course ${shown}`}
    >
      <Button
        render={<Link search={{ q: shown, term: "all" }} to="/courses" />}
      >
        Search for it
      </Button>
    </Missing>
  );
};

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
