"use client";
import { useParams } from "next/navigation";
import { ImportSet } from "@/components/local/ImportSet";

export default function ImportSetPage() {
  const { id } = useParams<{ id: string }>();
  return <ImportSet pid={id} />;
}
