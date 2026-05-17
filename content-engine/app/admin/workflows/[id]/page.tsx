import { WorkflowEditor } from "./editor";

export const dynamic = "force-dynamic";

export default function WorkflowEditorPage({ params }: { params: { id: string } }) {
  return <WorkflowEditor id={params.id} />;
}
