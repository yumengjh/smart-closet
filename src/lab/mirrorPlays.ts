/** 镜头玩法第一批候选提示词（效果验证用，验证后移到后台管理）。写法沿用试穿：正向说清换哪里、哪里不动。 */
export type Play = { id: string; group: string; name: string; prompt: string; hint: string }
const FACE = '保持人物的脸、体型和动作不变'
export const PLAYS: readonly Play[] = [
  { id: 'hair-wavy', group: '发型', name: '法式大波浪', hint: '正对镜头，露出头和肩膀', prompt: `把视频中人物的头发换成深棕色的长款大波浪卷发，发丝自然垂到胸前。${FACE}，衣服和背景保持原样。` },
  { id: 'hair-bob', group: '发型', name: '齐肩短发', hint: '正对镜头，左右转一下头', prompt: `把视频中人物的头发换成黑色齐下巴的波波头短发，带薄刘海。${FACE}，衣服和背景保持原样。` },
  { id: 'hair-pink', group: '发型', name: '只换发色：雾粉色', hint: '看发型有没有跟着变', prompt: `只把视频中人物的头发染成柔和的雾粉色，发型和长度保持原样。${FACE}，衣服和背景保持原样。` },
  { id: 'hair-short', group: '发型', name: '清爽短碎发', hint: '长发的人试，看两侧长发能否去掉', prompt: `把视频中人物的头发换成黑色清爽的短碎发，两侧和后颈剪短，露出耳朵。${FACE}，衣服和背景保持原样。` },
  { id: 'wear-glasses', group: '试戴', name: '细金框眼镜', hint: '靠近镜头，慢慢转头', prompt: '给视频中人物戴上一副细金边圆框眼镜，镜片透明，镜框贴合鼻梁和耳朵。保持人物的五官、发型、衣服、动作和背景不变。' },
  { id: 'wear-hat', group: '试戴', name: '米色贝雷帽', hint: '头顶上方留一点空', prompt: '给视频中人物戴上一顶米色羊毛贝雷帽，微微斜戴在头顶。保持人物的脸、发色、衣服、动作和背景不变。' },
  { id: 'wear-watch', group: '试戴', name: '银色手表', hint: '把手腕抬到胸前', prompt: '给视频中人物的手腕戴上一块银色金属表带、白色表盘的手表。保持人物的脸、发型、衣服、动作和背景不变。' },
  { id: 'wear-earring', group: '试戴', name: '珍珠耳环', hint: '把头发拨到耳后', prompt: '给视频中人物的耳朵戴上一对圆润的白色珍珠耳环。保持人物的脸、发型、衣服、动作和背景不变。' },
  { id: 'look-hanfu', group: '变装', name: '古风汉服', hint: '后退，露出上半身以上', prompt: `把视频中人物的衣服换成淡青色的宋制汉服，衣襟交叠，袖口宽大，面料轻薄飘逸，头发盘成古典发髻并插一支玉簪。${FACE}，背景保持原样。` },
  { id: 'look-cyber', group: '变装', name: '赛博机能风', hint: '动一动手臂，看衣服跟不跟手', prompt: `把视频中人物的衣服换成黑色机能风夹克，衣服上有蓝紫色发光线条和金属扣件。${FACE}，发型和背景保持原样。` },
  { id: 'look-gown', group: '变装', name: '红毯礼服', hint: '后退到全身', prompt: `把视频中人物的衣服换成酒红色丝绒长款晚礼服，长袖，有自然的光泽和垂坠感。${FACE}，发型和背景保持原样。` },
  { id: 'look-astronaut', group: '变装', name: '宇航员', hint: '看脸有没有被头盔挡掉', prompt: `把视频中人物的衣服换成白色宇航服，胸前有控制面板，不戴头盔。${FACE}，发型和背景保持原样。` },
  { id: 'scene-snow', group: '换场景', name: '雪山', hint: '看头发边缘干不干净', prompt: '把视频的背景换成阳光下的雪山，天空湛蓝，空中飘着细雪。保持人物的脸、发型、体型、衣服和动作不变。' },
  { id: 'scene-beach', group: '换场景', name: '日落海边', hint: '左右走动，看背景稳不稳', prompt: '把视频的背景换成日落时的海边沙滩，海浪缓缓拍岸，暖橙色的光。保持人物的脸、发型、体型、衣服和动作不变。' },
  { id: 'scene-stage', group: '换场景', name: '演唱会舞台', hint: '挥手，看灯光会不会闪', prompt: '把视频的背景换成演唱会舞台，身后有紫色和蓝色的聚光灯与大屏幕。保持人物的脸、发型、体型、衣服和动作不变。' },
  { id: 'hold-flower', group: '手里变出', name: '一束玫瑰', hint: '双手在胸前做抱花的姿势', prompt: '让视频中人物手中抱着一大束红玫瑰，用牛皮纸包着。保持人物的脸、发型、衣服和背景不变。' },
  { id: 'hold-cat', group: '手里变出', name: '抱一只橘猫', hint: '双手在胸前做抱的姿势', prompt: '让视频中人物怀里抱着一只毛茸茸的橘色小猫，小猫会眨眼和轻轻转头。保持人物的脸、发型、衣服和背景不变。' },
  { id: 'hold-fire', group: '手里变出', name: '掌心火焰', hint: '手心朝上，慢慢移动', prompt: '让视频中人物摊开的手掌上方悬浮一团蓝色的魔法火焰，火焰随手移动，轻轻照亮手指。保持人物的脸、发型、衣服和背景不变。' },
]
export const GROUPS = [...new Set(PLAYS.map(p => p.group))]
export type Verdict = '好' | '一般' | '不行'
export const ISSUES = ['没变化', '脸变了', '衣服被改', '闪烁抖动', '边缘脏', '不跟手', '不好看'] as const
export type Score = { verdict?: Verdict; issues: string[]; seconds: number; shot?: string; prompt?: string }
export type Scores = Record<string, Score>
export const scoreKey = (model: string, play: string) => `${model}|${play}`
/** 复制给开发的文字结果：不含截图。 */
export function report(scores: Scores): string {
  const lines: string[] = []
  for (const model of [...new Set(Object.keys(scores).map(k => k.split('|')[0]))]) {
    lines.push(`【${model}】`)
    for (const play of PLAYS) {
      const s = scores[scoreKey(model, play.id)]
      if (!s?.verdict) continue
      lines.push(`${play.group}·${play.name}：${s.verdict}${s.issues.length ? `（${s.issues.join('、')}）` : ''}，试了 ${Math.round(s.seconds)} 秒${s.prompt && s.prompt !== play.prompt ? `，改过提示词：${s.prompt}` : ''}`)
    }
  }
  return lines.join('\n')
}
