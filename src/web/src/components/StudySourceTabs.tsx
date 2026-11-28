import { Ui } from "@/lib/ui-language";
import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type StudySourceTab = "relevance" | "original";

export function StudySourceTabs({
  value,
  onChange,
  relevance,
  original,
}: {
  value: StudySourceTab;
  onChange: (value: StudySourceTab) => void;
  relevance: ReactNode;
  original: ReactNode;
}) {
  return (
    <Tabs
      className="mt-6"
      value={value}
      onValueChange={(tab) => onChange(tab === "original" ? "original" : "relevance")}
    >
      <TabsList aria-label="Source judgment sections" className="glass rounded-full">
        <TabsTrigger className="rounded-full" value="relevance">
          <Ui>{"Relevance"}</Ui>
        </TabsTrigger>
        <TabsTrigger className="rounded-full" value="original">
          <Ui>{"Original"}</Ui>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="relevance">{relevance}</TabsContent>
      <TabsContent value="original">{original}</TabsContent>
    </Tabs>
  );
}
