import { cn } from "@/lib/cn";

type FieldErrorProps = {
  id: string;
  message?: string | null;
  className?: string;
};

/** Always rendered with a reserved line so messages appear without shifting the layout. */
export function FieldError({ id, message, className }: FieldErrorProps) {
  return (
    <p id={id} className={cn("min-h-[18px] pt-1 text-xs leading-[18px] text-danger", className)}>
      {message}
    </p>
  );
}
