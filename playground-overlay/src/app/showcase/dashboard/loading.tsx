import { PageContainer } from "@/components/shared/content/page-container";
import { PageSkeleton } from "@/components/shared/feedback/page-skeleton";

export default function DashboardLoading() {
  return (
    <PageContainer>
      <PageSkeleton />
    </PageContainer>
  );
}
