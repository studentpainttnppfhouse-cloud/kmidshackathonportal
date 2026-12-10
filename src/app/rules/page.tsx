import { LegalPage } from "@/components/legal-page";
import { Markdown } from "@/components/competition-public";
import { RULES_V2 } from "@/lib/competition/rules-v2";

export const metadata = { title: "Rules & Information · KMIDS Hackathon 2027" };

export default function RulesPage() {
  const appendix = RULES_V2.indexOf("## Online judging rubric");
  return (
    <LegalPage title="Rules & Information" subtitle="KMIDS Hackathon 2027">
      <p><a href="#rubric">Jump to both judging rubrics</a></p>
      <Markdown source={RULES_V2.slice(0, appendix)} />
      <section id="rubric"><Markdown source={RULES_V2.slice(appendix)} /></section>
    </LegalPage>
  );
}
