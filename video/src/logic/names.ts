const ETHNIC = /(蒙古|藏|维吾尔|回|哈萨克|柯尔克孜|锡伯|塔吉克|乌孜别克|俄罗斯|达斡尔|鄂温克|鄂伦春|赫哲|满|朝鲜|壮|苗|侗|瑶|白|土家|哈尼|傣|傈僳|佤|拉祜|纳西|景颇|布朗|阿昌|普米|怒|德昂|独龙|基诺|彝|水|仡佬|布依|羌|土|仫佬|毛南|京|高山|黎|畲)+族?$/;

/** 用于画面展示的短名：去掉行政级别后缀与民族名。 */
export function shortName(name: string): string {
  let s = name.replace(/(市|地区|盟|林区|特别行政区)$/, "");
  s = s.replace(/自治州$/, "");
  // 单字民族名（京、白、水…）可能误伤普通地名：剥完至少要剩两个字
  for (;;) {
    const m = s.match(ETHNIC);
    if (!m || s.length - m[0].length < 2) break;
    s = s.slice(0, s.length - m[0].length);
  }
  return s;
}

/** 省份简称：广西壮族自治区 -> 广西，宁夏回族自治区 -> 宁夏。 */
export function shortProvince(p: string): string {
  return p
    .replace(/(壮族|回族|维吾尔|藏族)?自治区$/, "")
    .replace(/[省市]$/, "");
}
