import { C } from "@/shared/constants/theme";
import { Dispatch, SetStateAction } from "react";
import { ProfileSection } from "@/features/profile/types";
import { Pencil, X } from "lucide-react";

interface EditButtonProps {
  section: ProfileSection;
  editSection: ProfileSection | null;
  setEditSection: Dispatch<SetStateAction<ProfileSection | null>>;
}

export const EditButton = ({
  section,
  editSection,
  setEditSection,
}: EditButtonProps) => {
  return (
    <button
      onClick={() => setEditSection(editSection === section ? null : section)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "7px 12px",
        borderRadius: 10,
        border: `1px solid ${editSection === section ? C.lv2 : C.border2}`,
        background: editSection === section ? C.lvL : "#fff",
        color: editSection === section ? C.rp : C.t3,
        fontSize: 11,
        fontWeight: editSection === section ? 700 : 500,
        cursor: "pointer",
        fontFamily: "inherit",
        transition: "all .15s",
      }}
    >
      {editSection === section ? <X size={14} /> : <Pencil size={14} />}
      {editSection === section ? "Cancel" : "Edit"}
    </button>
  );
};
