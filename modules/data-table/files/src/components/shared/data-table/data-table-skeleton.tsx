import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function DataTableSkeletonRows({
  columns,
  rows = 5,
}: {
  readonly columns: number;
  readonly rows?: number;
}) {
  return Array.from({ length: rows }, (_, rowIndex) => (
    <TableRow key={rowIndex} aria-hidden="true">
      {Array.from({ length: columns }, (_, columnIndex) => (
        <TableCell key={columnIndex}>
          <Skeleton className="h-5 w-full max-w-40" />
        </TableCell>
      ))}
    </TableRow>
  ));
}

/** A standalone table placeholder for route `loading.tsx` files and Suspense fallbacks. */
export function DataTableSkeleton({
  columns,
  rows = 5,
  label = "Loading table",
}: {
  readonly columns: number;
  readonly rows?: number;
  readonly label?: string;
}) {
  return (
    <div role="status" aria-label={label} className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow aria-hidden="true">
            {Array.from({ length: columns }, (_, index) => (
              <TableHead key={index}>
                <Skeleton className="h-4 w-20" />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <DataTableSkeletonRows columns={columns} rows={rows} />
        </TableBody>
      </Table>
    </div>
  );
}
