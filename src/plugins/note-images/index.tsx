import type { DevMapPlugin } from "../types";
import { NoteImagesEditor } from "./NoteImagesEditor";

/**
 * 实验隔离开关：设为 false 即可一键下线备注图片粘贴插件，自动回退为纯文本备注框。
 */
export const NOTE_IMAGES_ENABLED = true;

export const noteImagesPlugin: DevMapPlugin = {
  id: "note-images-exp",
  name: "节点备注图片粘贴（实验）",
  description:
    "支持在节点备注中直接 Ctrl+V 粘贴截图、拖拽或选图插入；已保存项目落盘至 .devmap-assets/ 目录，未保存草稿自动压缩内嵌。",
  version: "0.1.0-exp",
  renderInspectorNotesSlot: (host, node) => (
    <NoteImagesEditor host={host} node={node} />
  ),
};
