import { ShieldAlertIcon } from "lucide-react";

import { EmptyState, type EmptyStateProps } from "@/components/shared/feedback/empty-state";

type ForbiddenStateProps = Omit<EmptyStateProps, "title"> & {
  title?: EmptyStateProps["title"];
};

/**
 * Message for content the user may not access. Presentational only: it performs no authorization
 * check. Decide access on the server, then render this state.
 */
export function ForbiddenState({
  title = "Access denied",
  description = "You don't have permission to view this content. Contact an administrator if you think this is a mistake.",
  icon = <ShieldAlertIcon />,
  ...props
}: ForbiddenStateProps) {
  return <EmptyState icon={icon} title={title} description={description} {...props} />;
}
