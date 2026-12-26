import { SLIDE_HEIGHT, SLIDE_WIDTH, type BlockFrame } from '@web3d/project-model';

/** 将 16:9 逻辑坐标转为百分比定位，保证发布 HTML 与编辑器画布等比一致。 */
export function frameToPercentStyle(frame: BlockFrame): string {
  const px = (value: number) => Number(((value / SLIDE_WIDTH) * 100).toFixed(4));
  const py = (value: number) => Number(((value / SLIDE_HEIGHT) * 100).toFixed(4));
  return `left:${px(frame.x)}%;top:${py(frame.y)}%;width:${px(frame.w)}%;height:${py(frame.h)}%;z-index:${Math.round(frame.z)}`;
}
