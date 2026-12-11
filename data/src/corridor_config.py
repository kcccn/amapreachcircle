"""16 座城市 · 111 对真实通勤走廊（222 条双向路线）观测配置。

所有坐标均为经高德 POI 核验的 GCJ-02 精确坐标，仅供内部物理模型超参校验与误差分析。
"""

SLOTS = [
    "03:00",
    "06:30", "07:00", "07:30", "08:00", "08:30", "09:00", "09:30",
    "10:30", "12:00", "14:00", "16:00",
    "17:00", "17:30", "18:00", "18:30", "19:00", "19:30",
    "21:00", "22:30",
]

TRANSIT_SLOTS = {"08:00", "18:00"}

CITIES = {
    "beijing": {
        "name": "北京市",
        "adcode": "110000",
        "transit_city": "010"
    },
    "shanghai": {
        "name": "上海市",
        "adcode": "310000",
        "transit_city": "021"
    },
    "guangzhou": {
        "name": "广州市",
        "adcode": "440100",
        "transit_city": "020"
    },
    "shenzhen": {
        "name": "深圳市",
        "adcode": "440300",
        "transit_city": "0755"
    },
    "foshan": {
        "name": "佛山市",
        "adcode": "440600",
        "transit_city": "0757"
    },
    "dongguan": {
        "name": "东莞市",
        "adcode": "441900",
        "transit_city": "0769"
    },
    "zhuhai": {
        "name": "珠海市",
        "adcode": "440400",
        "transit_city": "0756"
    },
    "zhongshan": {
        "name": "中山市",
        "adcode": "442000",
        "transit_city": "0760"
    },
    "huizhou": {
        "name": "惠州市",
        "adcode": "441300",
        "transit_city": "0752"
    },
    "jiangmen": {
        "name": "江门市",
        "adcode": "440700",
        "transit_city": "0750"
    },
    "zhaoqing": {
        "name": "肇庆市",
        "adcode": "441200",
        "transit_city": "0758"
    },
    "chongqing": {
        "name": "重庆市",
        "adcode": "500000",
        "transit_city": "023"
    },
    "chengdu": {
        "name": "成都市",
        "adcode": "510100",
        "transit_city": "028"
    },
    "tianjin": {
        "name": "天津市",
        "adcode": "120000",
        "transit_city": "022"
    },
    "dalian": {
        "name": "大连市",
        "adcode": "210200",
        "transit_city": "0411"
    },
    "qingdao": {
        "name": "青岛市",
        "adcode": "370200",
        "transit_city": "0532"
    }
}

LANDMARKS = {
    "bj_cp": {
        "name": "昌平城区",
        "gcj": [
            116.23359,
            40.22055
        ],
        "poi": "昌平(地铁站)"
    },
    "bj_fs": {
        "name": "房山良乡",
        "gcj": [
            116.140804,
            39.723202
        ],
        "poi": "良乡南关(地铁站)"
    },
    "bj_gm": {
        "name": "国贸CBD",
        "gcj": [
            116.458443,
            39.912666
        ],
        "poi": "国贸大厦(中国国际贸易中心北区)"
    },
    "bj_hlg": {
        "name": "回龙观",
        "gcj": [
            116.336116,
            40.0708
        ],
        "poi": "回龙观(地铁站)"
    },
    "bj_jrj": {
        "name": "金融街",
        "gcj": [
            116.361563,
            39.915619
        ],
        "poi": "金融街购物中心"
    },
    "bj_sd": {
        "name": "上地",
        "gcj": [
            116.320193,
            40.033007
        ],
        "poi": "上地(地铁站)"
    },
    "bj_sdjc": {
        "name": "首都机场T3",
        "gcj": [
            116.613661,
            40.06515
        ],
        "poi": "北京首都国际机场3号航站楼"
    },
    "bj_sgy": {
        "name": "首钢园",
        "gcj": [
            116.155232,
            39.915415
        ],
        "poi": "首钢园"
    },
    "bj_tty": {
        "name": "天通苑",
        "gcj": [
            116.41289,
            40.075248
        ],
        "poi": "天通苑(地铁站)"
    },
    "bj_tzby": {
        "name": "通州北苑",
        "gcj": [
            116.637252,
            39.903864
        ],
        "poi": "通州北苑(地铁站)"
    },
    "bj_wj": {
        "name": "望京",
        "gcj": [
            116.481075,
            39.996743
        ],
        "poi": "望京SOHO"
    },
    "bj_wks": {
        "name": "五棵松",
        "gcj": [
            116.273987,
            39.907456
        ],
        "poi": "五棵松(地铁站)"
    },
    "bj_x2q": {
        "name": "西二旗",
        "gcj": [
            116.306295,
            40.053034
        ],
        "poi": "西二旗(地铁站)"
    },
    "bj_yz": {
        "name": "亦庄",
        "gcj": [
            116.51339,
            39.793132
        ],
        "poi": "荣京东街(地铁站)"
    },
    "bj_zgc": {
        "name": "中关村",
        "gcj": [
            116.315157,
            39.980256
        ],
        "poi": "中关村广场"
    },
    "cd_cdz": {
        "name": "成都东站",
        "gcj": [
            104.140947,
            30.628779
        ],
        "poi": "成都东站"
    },
    "cd_cxl": {
        "name": "春熙路",
        "gcj": [
            104.0808,
            30.6542
        ],
        "poi": "红星路三段/东大街口(通车路口)"
    },
    "cd_jrc": {
        "name": "金融城",
        "gcj": [
            104.076544,
            30.581039
        ],
        "poi": "成都金融城"
    },
    "cd_lqy": {
        "name": "龙泉驿",
        "gcj": [
            104.267966,
            30.560111
        ],
        "poi": "龙泉驿(地铁站)"
    },
    "cd_qywd": {
        "name": "青羊万达",
        "gcj": [
            103.973183,
            30.676126
        ],
        "poi": "万达广场(成都青羊店)"
    },
    "cd_sljc": {
        "name": "双流机场",
        "gcj": [
            103.951229,
            30.559807
        ],
        "poi": "成都双流国际机场"
    },
    "cd_tfgc": {
        "name": "天府广场",
        "gcj": [
            104.065861,
            30.657401
        ],
        "poi": "天府广场"
    },
    "cd_tfjc": {
        "name": "天府机场",
        "gcj": [
            104.446518,
            30.308016
        ],
        "poi": "成都天府国际机场"
    },
    "cd_tfrjy": {
        "name": "天府软件园",
        "gcj": [
            104.071199,
            30.541204
        ],
        "poi": "天府软件园"
    },
    "cd_wj": {
        "name": "温江",
        "gcj": [
            103.860554,
            30.684316
        ],
        "poi": "光华公园(地铁站)"
    },
    "cd_xd": {
        "name": "新都",
        "gcj": [
            104.155818,
            30.822369
        ],
        "poi": "宝光桂湖文化旅游区桂湖森林广场"
    },
    "cd_xp": {
        "name": "犀浦",
        "gcj": [
            103.969815,
            30.757706
        ],
        "poi": "犀浦(地铁站)"
    },
    "cq_cqbz": {
        "name": "重庆北站",
        "gcj": [
            106.550953,
            29.609378
        ],
        "poi": "重庆北站"
    },
    "cq_dp": {
        "name": "大坪",
        "gcj": [
            106.51256,
            29.536138
        ],
        "poi": "龙湖重庆时代天街"
    },
    "cq_gyq": {
        "name": "观音桥",
        "gcj": [
            106.532427,
            29.574602
        ],
        "poi": "观音桥步行街"
    },
    "cq_jbjc": {
        "name": "江北机场",
        "gcj": [
            106.657653,
            29.722563
        ],
        "poi": "重庆江北国际机场"
    },
    "cq_jbz": {
        "name": "江北嘴",
        "gcj": [
            106.567912,
            29.571902
        ],
        "poi": "江北嘴中央商务区"
    },
    "cq_jfb": {
        "name": "解放碑",
        "gcj": [
            106.575329,
            29.557253
        ],
        "poi": "解放碑步行街"
    },
    "cq_ljt": {
        "name": "李家沱",
        "gcj": [
            106.543102,
            29.463014
        ],
        "poi": "李家沱正街"
    },
    "cq_np": {
        "name": "南坪",
        "gcj": [
            106.564226,
            29.525743
        ],
        "poi": "南坪步行街"
    },
    "cq_rjb": {
        "name": "冉家坝",
        "gcj": [
            106.498821,
            29.598628
        ],
        "poi": "冉家坝(地铁站)"
    },
    "cq_spb": {
        "name": "沙坪坝",
        "gcj": [
            106.462431,
            29.557122
        ],
        "poi": "三峡广场"
    },
    "cq_yjp": {
        "name": "杨家坪",
        "gcj": [
            106.515287,
            29.510047
        ],
        "poi": "杨家坪步行商业区"
    },
    "cq_zms": {
        "name": "照母山",
        "gcj": [
            106.51695,
            29.638117
        ],
        "poi": "恒大照母山山水城3期"
    },
    "dg_ca": {
        "name": "东莞长安",
        "gcj": [
            113.821426,
            22.808967
        ],
        "poi": "东莞长安万达广场"
    },
    "dg_hm": {
        "name": "东莞虎门",
        "gcj": [
            113.673604,
            22.860472
        ],
        "poi": "虎门站"
    },
    "dg_nc": {
        "name": "东莞南城",
        "gcj": [
            113.760744,
            23.010885
        ],
        "poi": "鸿福路地铁站D2口"
    },
    "dg_ssh": {
        "name": "东莞松山湖",
        "gcj": [
            113.883281,
            22.923672
        ],
        "poi": "松山湖管委会(公交站)"
    },
    "dl_dg": {
        "name": "东港",
        "gcj": [
            121.698262,
            38.918777
        ],
        "poi": "大连东港商务区"
    },
    "dl_dlbz": {
        "name": "大连北站",
        "gcj": [
            121.607299,
            39.01671
        ],
        "poi": "大连北站"
    },
    "dl_gxyq": {
        "name": "高新园区",
        "gcj": [
            121.533722,
            38.862156
        ],
        "poi": "万达广场(大连高新店)"
    },
    "dl_hngc": {
        "name": "华南广场",
        "gcj": [
            121.586517,
            38.989678
        ],
        "poi": "华南广场"
    },
    "dl_jz": {
        "name": "金州开发区",
        "gcj": [
            121.782652,
            39.050179
        ],
        "poi": "大连经济技术开发区管理委员会"
    },
    "dl_ls": {
        "name": "旅顺新市区",
        "gcj": [
            121.38984,
            38.823779
        ],
        "poi": "旅顺联宜塑料"
    },
    "dl_qnwb": {
        "name": "青泥洼桥",
        "gcj": [
            121.631086,
            38.916526
        ],
        "poi": "青泥洼桥(地铁站)"
    },
    "dl_qs": {
        "name": "泉水",
        "gcj": [
            121.616818,
            39.001358
        ],
        "poi": "泉水(地铁站)"
    },
    "dl_rmgc": {
        "name": "人民广场",
        "gcj": [
            121.615559,
            38.911626
        ],
        "poi": "人民广场"
    },
    "dl_xal": {
        "name": "西安路",
        "gcj": [
            121.589207,
            38.917466
        ],
        "poi": "大连市西安路商业街"
    },
    "dl_xhgc": {
        "name": "星海广场",
        "gcj": [
            121.587922,
            38.882006
        ],
        "poi": "星海广场"
    },
    "dl_zszjc": {
        "name": "周水子机场",
        "gcj": [
            121.542585,
            38.964154
        ],
        "poi": "大连周水子国际机场"
    },
    "fs_qdh": {
        "name": "佛山千灯湖",
        "gcj": [
            113.146338,
            23.053292
        ],
        "poi": "市民广场"
    },
    "fs_sddl": {
        "name": "顺德大良",
        "gcj": [
            113.255086,
            22.835613
        ],
        "poi": "清晖园"
    },
    "fs_zm": {
        "name": "佛山祖庙",
        "gcj": [
            113.11351,
            23.028945
        ],
        "poi": "祖庙"
    },
    "gz_bjl": {
        "name": "越秀北京路",
        "gcj": [
            113.267679,
            23.120946
        ],
        "poi": "北京路步行街"
    },
    "gz_byjc": {
        "name": "白云机场",
        "gcj": [
            113.304651,
            23.377894
        ],
        "poi": "广州白云国际机场"
    },
    "gz_byxc": {
        "name": "白云新城",
        "gcj": [
            113.276344,
            23.190408
        ],
        "poi": "白云新城"
    },
    "gz_fc": {
        "name": "荔湾芳村",
        "gcj": [
            113.236726,
            23.098251
        ],
        "poi": "芳村(地铁站)"
    },
    "gz_gznz": {
        "name": "广州南站",
        "gcj": [
            113.269097,
            22.988344
        ],
        "poi": "广州南站"
    },
    "gz_hd": {
        "name": "花都城区",
        "gcj": [
            113.219871,
            23.401172
        ],
        "poi": "花都广场"
    },
    "gz_jrc": {
        "name": "广州金融城",
        "gcj": [
            113.38111,
            23.114722
        ],
        "poi": "广州国际金融城(建设中)"
    },
    "gz_kc": {
        "name": "海珠客村",
        "gcj": [
            113.320331,
            23.096197
        ],
        "poi": "客村(地铁站)"
    },
    "gz_kxc": {
        "name": "黄埔科学城",
        "gcj": [
            113.419812,
            23.166186
        ],
        "poi": "广州科学城"
    },
    "gz_nsjm": {
        "name": "南沙蕉门",
        "gcj": [
            113.527502,
            22.800704
        ],
        "poi": "蕉门(地铁站)"
    },
    "gz_pz": {
        "name": "琶洲",
        "gcj": [
            113.360903,
            23.100952
        ],
        "poi": "广交会展馆"
    },
    "gz_sq": {
        "name": "番禺市桥",
        "gcj": [
            113.385642,
            22.935482
        ],
        "poi": "番禺广场(地铁站)"
    },
    "gz_tyzx": {
        "name": "天河体育中心",
        "gcj": [
            113.325064,
            23.137455
        ],
        "poi": "广州天河体育中心"
    },
    "gz_xt": {
        "name": "增城新塘",
        "gcj": [
            113.604472,
            23.131731
        ],
        "poi": "新塘(地铁站)"
    },
    "gz_zjxc": {
        "name": "珠江新城",
        "gcj": [
            113.321202,
            23.119366
        ],
        "poi": "珠江新城(地铁站)"
    },
    "hz_hy": {
        "name": "惠州惠阳",
        "gcj": [
            114.464433,
            22.789501
        ],
        "poi": "淡水"
    },
    "hz_jb": {
        "name": "惠州江北",
        "gcj": [
            114.414823,
            23.103972
        ],
        "poi": "华贸天地"
    },
    "hz_zk": {
        "name": "惠州仲恺",
        "gcj": [
            114.342453,
            23.020383
        ],
        "poi": "惠州仲恺高新区管委会"
    },
    "jm_hs": {
        "name": "江门鹤山",
        "gcj": [
            112.970796,
            22.755859
        ],
        "poi": "沙坪汽车总站(公交站)"
    },
    "jm_pj": {
        "name": "江门蓬江",
        "gcj": [
            113.084528,
            22.61768
        ],
        "poi": "江门蓬江万达广场"
    },
    "jm_xh": {
        "name": "江门新会",
        "gcj": [
            113.049057,
            22.528632
        ],
        "poi": "新会市会城区"
    },
    "qd_cy": {
        "name": "城阳正阳路",
        "gcj": [
            120.401642,
            36.304916
        ],
        "poi": "正阳路"
    },
    "qd_hdcjl": {
        "name": "黄岛长江路",
        "gcj": [
            120.180634,
            35.968771
        ],
        "poi": "长江路"
    },
    "qd_hdtdw": {
        "name": "黄岛唐岛湾",
        "gcj": [
            120.199437,
            35.926987
        ],
        "poi": "唐岛湾景区"
    },
    "qd_jdjc": {
        "name": "胶东机场",
        "gcj": [
            120.093925,
            36.360083
        ],
        "poi": "青岛胶东国际机场"
    },
    "qd_jjl": {
        "name": "崂山金家岭",
        "gcj": [
            120.450075,
            36.116875
        ],
        "poi": "金家岭金融区"
    },
    "qd_jm": {
        "name": "即墨城区",
        "gcj": [
            120.467939,
            36.388494
        ],
        "poi": "即墨古城"
    },
    "qd_lc": {
        "name": "李村",
        "gcj": [
            120.4222,
            36.159377
        ],
        "poi": "向阳路步行街"
    },
    "qd_qdbz": {
        "name": "青岛北站",
        "gcj": [
            120.375693,
            36.168977
        ],
        "poi": "青岛北站"
    },
    "qd_td": {
        "name": "台东",
        "gcj": [
            120.354123,
            36.083505
        ],
        "poi": "台东步行街"
    },
    "qd_wsgc": {
        "name": "五四广场",
        "gcj": [
            120.384576,
            36.06274
        ],
        "poi": "五四广场"
    },
    "qd_zq": {
        "name": "栈桥",
        "gcj": [
            120.3193,
            36.061736
        ],
        "poi": "栈桥景区"
    },
    "sh_bswd": {
        "name": "宝山万达",
        "gcj": [
            121.447276,
            31.323817
        ],
        "poi": "万达广场(上海宝山店)"
    },
    "sh_chj": {
        "name": "漕河泾",
        "gcj": [
            121.397769,
            31.170644
        ],
        "poi": "漕河泾开发区(地铁站)"
    },
    "sh_dn": {
        "name": "大宁国际",
        "gcj": [
            121.452239,
            31.274037
        ],
        "poi": "大宁国际商业广场"
    },
    "sh_hq": {
        "name": "虹桥枢纽",
        "gcj": [
            121.320081,
            31.193964
        ],
        "poi": "上海虹桥站"
    },
    "sh_jas": {
        "name": "静安寺",
        "gcj": [
            121.44532,
            31.223505
        ],
        "poi": "静安寺"
    },
    "sh_jdxc": {
        "name": "嘉定新城",
        "gcj": [
            121.254294,
            31.330062
        ],
        "poi": "嘉定新城(地铁站)"
    },
    "sh_ljz": {
        "name": "陆家嘴",
        "gcj": [
            121.506251,
            31.237985
        ],
        "poi": "陆家嘴中心绿地"
    },
    "sh_pdjc": {
        "name": "浦东机场",
        "gcj": [
            121.808682,
            31.142267
        ],
        "poi": "上海浦东国际机场"
    },
    "sh_qpxc": {
        "name": "青浦新城",
        "gcj": [
            121.12567,
            31.158925
        ],
        "poi": "青浦新城(地铁站)"
    },
    "sh_qt": {
        "name": "前滩",
        "gcj": [
            121.481489,
            31.152823
        ],
        "poi": "前滩太古里"
    },
    "sh_rmgc": {
        "name": "人民广场",
        "gcj": [
            121.475213,
            31.228827
        ],
        "poi": "上海人民广场"
    },
    "sh_sjdd": {
        "name": "世纪大道",
        "gcj": [
            121.527213,
            31.228682
        ],
        "poi": "世纪大道(地铁站)"
    },
    "sh_sjxc": {
        "name": "松江新城",
        "gcj": [
            121.230739,
            31.030295
        ],
        "poi": "松江新城(地铁站)"
    },
    "sh_wjc": {
        "name": "五角场",
        "gcj": [
            121.517465,
            31.300202
        ],
        "poi": "五角场"
    },
    "sh_xjh": {
        "name": "徐家汇",
        "gcj": [
            121.440641,
            31.193908
        ],
        "poi": "徐家汇源"
    },
    "sh_xz": {
        "name": "莘庄",
        "gcj": [
            121.385373,
            31.111152
        ],
        "poi": "莘庄(地铁站)"
    },
    "sh_zj": {
        "name": "张江科学城",
        "gcj": [
            121.601989,
            31.204213
        ],
        "poi": "金科路(地铁站)"
    },
    "sz_bajc": {
        "name": "宝安机场",
        "gcj": [
            113.808156,
            22.636116
        ],
        "poi": "深圳宝安国际机场"
    },
    "sz_bj": {
        "name": "布吉",
        "gcj": [
            114.121159,
            22.60233
        ],
        "poi": "布吉(地铁站)"
    },
    "sz_ftcbd": {
        "name": "福田CBD",
        "gcj": [
            114.059614,
            22.543673
        ],
        "poi": "深圳市民中心"
    },
    "sz_gmkxc": {
        "name": "光明科学城",
        "gcj": [
            113.932831,
            22.747433
        ],
        "poi": "凤凰城(地铁站)"
    },
    "sz_lgdy": {
        "name": "龙岗大运",
        "gcj": [
            114.216285,
            22.695974
        ],
        "poi": "深圳大运中心"
    },
    "sz_lhdm": {
        "name": "罗湖东门",
        "gcj": [
            114.115817,
            22.544098
        ],
        "poi": "东门老街"
    },
    "sz_nskjy": {
        "name": "南山科技园",
        "gcj": [
            113.953842,
            22.540236
        ],
        "poi": "高新园(地铁站)"
    },
    "sz_ps": {
        "name": "坪山中心",
        "gcj": [
            114.351613,
            22.706898
        ],
        "poi": "坪山中心(地铁站)"
    },
    "sz_qh": {
        "name": "前海",
        "gcj": [
            113.904392,
            22.525763
        ],
        "poi": "前海时代"
    },
    "sz_sj": {
        "name": "沙井",
        "gcj": [
            113.824434,
            22.730849
        ],
        "poi": "沙井(地铁站)"
    },
    "sz_sk": {
        "name": "蛇口",
        "gcj": [
            113.917846,
            22.482264
        ],
        "poi": "海上世界"
    },
    "sz_szbz": {
        "name": "深圳北站",
        "gcj": [
            114.029506,
            22.609878
        ],
        "poi": "深圳北站"
    },
    "tj_bhjc": {
        "name": "滨海机场",
        "gcj": [
            117.362116,
            39.127015
        ],
        "poi": "天津滨海国际机场"
    },
    "tj_bjd": {
        "name": "滨江道",
        "gcj": [
            117.201272,
            39.126775
        ],
        "poi": "滨江道步行街(天津·金街店)"
    },
    "tj_hdwd": {
        "name": "河东万达",
        "gcj": [
            117.254451,
            39.124402
        ],
        "poi": "天津河东万达广场"
    },
    "tj_ht": {
        "name": "海泰高新区",
        "gcj": [
            117.091988,
            39.0769
        ],
        "poi": "西青区华苑产业园区"
    },
    "tj_mj": {
        "name": "梅江",
        "gcj": [
            117.21414,
            39.040038
        ],
        "poi": "天津梅江会展中心"
    },
    "tj_nkdx": {
        "name": "南开大学",
        "gcj": [
            117.167326,
            39.103682
        ],
        "poi": "南开大学八里台校区"
    },
    "tj_stc": {
        "name": "中新生态城",
        "gcj": [
            117.755118,
            39.10675
        ],
        "poi": "中新天津生态城旅游度假区"
    },
    "tj_tjnz": {
        "name": "天津南站",
        "gcj": [
            117.060808,
            39.056892
        ],
        "poi": "天津南站"
    },
    "tj_tjxz": {
        "name": "天津西站",
        "gcj": [
            117.162943,
            39.158704
        ],
        "poi": "天津西站"
    },
    "tj_tjz": {
        "name": "天津站",
        "gcj": [
            117.210089,
            39.135951
        ],
        "poi": "天津站"
    },
    "tj_wq": {
        "name": "武清城区",
        "gcj": [
            117.014914,
            39.373191
        ],
        "poi": "武清站"
    },
    "tj_xbl": {
        "name": "小白楼",
        "gcj": [
            117.21492,
            39.115676
        ],
        "poi": "小白楼"
    },
    "tj_yjb": {
        "name": "滨海于家堡",
        "gcj": [
            117.684732,
            39.00496
        ],
        "poi": "滨海站"
    },
    "tj_zbz": {
        "name": "西青中北镇",
        "gcj": [
            117.091732,
            39.126478
        ],
        "poi": "中北镇人民政府"
    },
    "zh_gb": {
        "name": "珠海拱北",
        "gcj": [
            113.553982,
            22.215876
        ],
        "poi": "珠海拱北口岸"
    },
    "zh_hq": {
        "name": "珠海横琴",
        "gcj": [
            113.549232,
            22.138106
        ],
        "poi": "珠海横琴口岸"
    },
    "zh_jd": {
        "name": "珠海吉大",
        "gcj": [
            113.580122,
            22.25475
        ],
        "poi": "珠海免税商场"
    },
    "zh_jw": {
        "name": "珠海金湾",
        "gcj": [
            113.362199,
            22.11928
        ],
        "poi": "航空新城"
    },
    "zq_dz": {
        "name": "肇庆端州",
        "gcj": [
            112.469484,
            23.054505
        ],
        "poi": "七星岩牌坊"
    },
    "zq_gy": {
        "name": "肇庆高要",
        "gcj": [
            112.448141,
            23.02336
        ],
        "poi": "南岸"
    },
    "zq_xq": {
        "name": "肇庆新区",
        "gcj": [
            112.609176,
            23.208905
        ],
        "poi": "肇庆新区体育中心"
    },
    "zs_ch": {
        "name": "中山翠亨",
        "gcj": [
            113.598652,
            22.555404
        ],
        "poi": "马鞍岛"
    },
    "zs_sq": {
        "name": "中山石岐",
        "gcj": [
            113.382243,
            22.532406
        ],
        "poi": "大信新都汇(石岐店)"
    },
    "zs_xl": {
        "name": "中山小榄",
        "gcj": [
            113.250866,
            22.672027
        ],
        "poi": "中山市小榄镇人民政府"
    },
    "bj_dxhc": {
        "name": "大兴黄村",
        "gcj": [
            116.332631,
            39.731769
        ],
        "poi": "黄村西大街(地铁站)"
    },
    "bj_xd": {
        "name": "西单",
        "gcj": [
            116.37296,
            39.910884
        ],
        "poi": "西单大悦城"
    },
    "sh_jq": {
        "name": "金桥",
        "gcj": [
            121.57947,
            31.255737
        ],
        "poi": "金桥国际商业广场"
    },
    "sh_pjz": {
        "name": "浦江镇",
        "gcj": [
            121.506272,
            31.09659
        ],
        "poi": "浦江镇(地铁站)"
    },
    "dg_tx": {
        "name": "东莞塘厦",
        "gcj": [
            114.072522,
            22.807118
        ],
        "poi": "东莞市塘厦镇人民政府"
    },
    "sz_lh": {
        "name": "深圳龙华",
        "gcj": [
            114.022419,
            22.651629
        ],
        "poi": "龙华(地铁站)"
    },
    "cq_dxc": {
        "name": "大学城",
        "gcj": [
            106.308908,
            29.60735
        ],
        "poi": "大学城(地铁站)"
    },
    "cq_cy": {
        "name": "茶园",
        "gcj": [
            106.642898,
            29.487559
        ],
        "poi": "茶园(地铁站)"
    },
    "cd_kzxz": {
        "name": "宽窄巷子",
        "gcj": [
            104.0518,
            30.6634
        ],
        "poi": "长顺上街/金河路口(通车路口)"
    },
    "dl_syw": {
        "name": "梭鱼湾",
        "gcj": [
            121.625931,
            38.962558
        ],
        "poi": "梭鱼湾(地铁站)"
    }
}

CORRIDORS = [

    ('sh_01', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_ljz', 'sh_hq', '东西主轴·延安高架+越江'),

    ('sh_02', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_zj', 'sh_rmgc', '浦东-浦西核心跨江'),

    ('sh_03', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_wjc', 'sh_xjh', '东北-西南内中环'),

    ('sh_04', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_jas', 'sh_jdxc', '中心城-西北远郊射线'),

    ('sh_05', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_xz', 'sh_pdjc', '西南-远郊高速'),

    ('sh_06', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_qt', 'sh_ljz', '浦东沿江南北短距核心'),

    ('sh_07', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_chj', 'sh_sjxc', '西南产业-新城潮汐'),

    ('sh_08', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_dn', 'sh_sjdd', '浦西中北-浦东跨江'),

    ('sh_09', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_bswd', 'sh_rmgc', '北部南北高架瓶颈'),

    ('sh_10', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_qpxc', 'sh_hq', '西郊-枢纽高速'),

    ('sh_11', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_wjc', 'sh_jq', '北侧外环越江·翔殷路/军工路隧道'),

    ('sh_12', 'shanghai', 'shanghai', 'shanghai', 'intra', 'sh_xz', 'sh_pjz', '南侧外环越江·徐浦大桥/浦星公路'),

    ('gz_01', 'guangzhou', 'guangzhou', 'guangzhou', 'intra', 'gz_zjxc', 'gz_gznz', 'CBD-番禺跨江通勤'),

    ('gz_02', 'guangzhou', 'guangzhou', 'guangzhou', 'intra', 'gz_tyzx', 'gz_byjc', '中轴-北部机场高速'),

    ('gz_03', 'guangzhou', 'guangzhou', 'guangzhou', 'intra', 'gz_bjl', 'gz_kxc', '老城-东部产业带'),

    ('gz_04', 'guangzhou', 'guangzhou', 'guangzhou', 'intra', 'gz_pz', 'gz_nsjm', '主城-南部远郊高速'),

    ('gz_05', 'guangzhou', 'guangzhou', 'guangzhou', 'intra', 'gz_zjxc', 'gz_xt', '中心城-东部射线'),

    ('gz_06', 'guangzhou', 'guangzhou', 'guangzhou', 'intra', 'gz_fc', 'gz_sq', '西部老城-番禺跨江'),

    ('gz_07', 'guangzhou', 'guangzhou', 'guangzhou', 'intra', 'gz_byxc', 'gz_kc', '南北穿城主轴'),

    ('gz_08', 'guangzhou', 'guangzhou', 'guangzhou', 'intra', 'gz_jrc', 'gz_hd', '东中-北郊高速'),

    ('sz_01', 'shenzhen', 'shenzhen', 'shenzhen', 'intra', 'sz_ftcbd', 'sz_nskjy', '深南/滨海东西核心轴'),

    ('sz_02', 'shenzhen', 'shenzhen', 'shenzhen', 'intra', 'sz_ftcbd', 'sz_szbz', '梅林关南北潮汐'),

    ('sz_03', 'shenzhen', 'shenzhen', 'shenzhen', 'intra', 'sz_qh', 'sz_bajc', '西部沿江高速'),

    ('sz_04', 'shenzhen', 'shenzhen', 'shenzhen', 'intra', 'sz_lhdm', 'sz_lgdy', '关内-东部组团长距'),

    ('sz_05', 'shenzhen', 'shenzhen', 'shenzhen', 'intra', 'sz_nskjy', 'sz_gmkxc', '西南-西北快速'),

    ('sz_06', 'shenzhen', 'shenzhen', 'shenzhen', 'intra', 'sz_ftcbd', 'sz_ps', '跨东西远郊射线'),

    ('sz_07', 'shenzhen', 'shenzhen', 'shenzhen', 'intra', 'sz_sk', 'sz_bj', '西南海滨-中东关口'),

    ('sz_08', 'shenzhen', 'shenzhen', 'shenzhen', 'intra', 'sz_qh', 'sz_sj', '宝安南北纵轴'),

    ('fs_01', 'foshan', 'foshan', 'foshan', 'intra', 'fs_zm', 'fs_qdh', '禅城-桂城核心'),

    ('fs_02', 'foshan', 'foshan', 'foshan', 'intra', 'fs_zm', 'fs_sddl', '禅城-顺德南北主轴'),

    ('dg_01', 'dongguan', 'dongguan', 'dongguan', 'intra', 'dg_nc', 'dg_ssh', '市中心-松山湖科创轴'),

    ('dg_02', 'dongguan', 'dongguan', 'dongguan', 'intra', 'dg_nc', 'dg_hm', '市中心-虎门滨海轴'),

    ('zh_01', 'zhuhai', 'zhuhai', 'zhuhai', 'intra', 'zh_gb', 'zh_hq', '主城-横琴跨海'),

    ('zh_02', 'zhuhai', 'zhuhai', 'zhuhai', 'intra', 'zh_jd', 'zh_jw', '香洲-金湾跨江大桥'),

    ('zs_01', 'zhongshan', 'zhongshan', 'zhongshan', 'intra', 'zs_sq', 'zs_ch', '主城-深中门户'),

    ('zs_02', 'zhongshan', 'zhongshan', 'zhongshan', 'intra', 'zs_sq', 'zs_xl', '石岐-小榄镇街主轴'),

    ('hz_01', 'huizhou', 'huizhou', 'huizhou', 'intra', 'hz_jb', 'hz_hy', '惠城-惠阳临深轴'),

    ('hz_02', 'huizhou', 'huizhou', 'huizhou', 'intra', 'hz_jb', 'hz_zk', '惠城-仲恺产业轴'),

    ('jm_01', 'jiangmen', 'jiangmen', 'jiangmen', 'intra', 'jm_pj', 'jm_xh', '蓬江-新会同城轴'),

    ('jm_02', 'jiangmen', 'jiangmen', 'jiangmen', 'intra', 'jm_pj', 'jm_hs', '蓬江-鹤山北向射线'),

    ('zq_01', 'zhaoqing', 'zhaoqing', 'zhaoqing', 'intra', 'zq_dz', 'zq_xq', '端州-肇庆新区主轴'),

    ('zq_02', 'zhaoqing', 'zhaoqing', 'zhaoqing', 'intra', 'zq_dz', 'zq_gy', '端州-高要跨西江大桥'),

    ('prd_01', 'prd_intercity', 'guangzhou', 'foshan', 'intercity', 'gz_zjxc', 'fs_qdh', '广佛核心'),

    ('prd_02', 'prd_intercity', 'guangzhou', 'foshan', 'intercity', 'gz_gznz', 'fs_zm', '广佛南轴'),

    ('prd_03', 'prd_intercity', 'guangzhou', 'dongguan', 'intercity', 'gz_tyzx', 'dg_nc', '广莞主轴'),

    ('prd_04', 'prd_intercity', 'guangzhou', 'dongguan', 'intercity', 'gz_nsjm', 'dg_hm', '广莞跨江·南沙/虎门大桥'),

    ('prd_05', 'prd_intercity', 'guangzhou', 'zhongshan', 'intercity', 'gz_sq', 'zs_sq', '广中轴'),

    ('prd_06', 'prd_intercity', 'guangzhou', 'zhaoqing', 'intercity', 'gz_fc', 'zq_dz', '广肇轴'),

    ('prd_07', 'prd_intercity', 'shenzhen', 'dongguan', 'intercity', 'sz_nskjy', 'dg_ssh', '深莞科教轴'),

    ('prd_08', 'prd_intercity', 'shenzhen', 'dongguan', 'intercity', 'sz_qh', 'dg_ca', '深莞西轴'),

    ('prd_09', 'prd_intercity', 'shenzhen', 'zhongshan', 'intercity', 'sz_qh', 'zs_ch', '深中通道'),

    ('prd_10', 'prd_intercity', 'shenzhen', 'huizhou', 'intercity', 'sz_lgdy', 'hz_hy', '深惠轴'),

    ('prd_11', 'prd_intercity', 'zhuhai', 'zhongshan', 'intercity', 'zh_gb', 'zs_sq', '珠中同城'),

    ('prd_12', 'prd_intercity', 'foshan', 'jiangmen', 'intercity', 'fs_zm', 'jm_pj', '佛江跨珠西'),

    ('prd_13', 'prd_intercity', 'dongguan', 'huizhou', 'intercity', 'dg_ssh', 'hz_jb', '莞惠科创轴'),

    ('prd_14', 'prd_intercity', 'guangzhou', 'shenzhen', 'intercity', 'gz_zjxc', 'sz_ftcbd', '广深高速城际主动脉'),

    ('prd_15', 'prd_intercity', 'dongguan', 'shenzhen', 'intercity', 'dg_tx', 'sz_lh', '莞深跨市日常强潮汐通勤'),

    ('cq_01', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_jfb', 'cq_gyq', '跨嘉陵江核心强瓶颈'),

    ('cq_02', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_jfb', 'cq_zms', '渝中-两江核心潮汐'),

    ('cq_03', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_spb', 'cq_np', '主城东西跨江轴'),

    ('cq_04', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_gyq', 'cq_jbjc', '核心-江北机场快速'),

    ('cq_05', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_yjp', 'cq_gyq', '九龙坡-江北嘉华大桥'),

    ('cq_06', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_cqbz', 'cq_np', '渝北-南岸跨长江主轴'),

    ('cq_07', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_dp', 'cq_rjb', '渝中-渝北内环核心纵轴'),

    ('cq_08', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_jbz', 'cq_ljt', '江北-巴南双跨江'),

    ('cq_09', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_dxc', 'cq_spb', '中梁山/双碑穿山隧道瓶颈'),

    ('cq_10', 'chongqing', 'chongqing', 'chongqing', 'intra', 'cq_np', 'cq_cy', '真武山穿山隧道瓶颈'),

    ('cd_01', 'chengdu', 'chengdu', 'chengdu', 'intra', 'cd_tfgc', 'cd_jrc', '天府大道南北潮汐'),

    ('cd_02', 'chengdu', 'chengdu', 'chengdu', 'intra', 'cd_cxl', 'cd_sljc', '中心-双流机场高速'),

    ('cd_03', 'chengdu', 'chengdu', 'chengdu', 'intra', 'cd_cxl', 'cd_kzxz', '二环内信号密集老城区短距'),

    ('cd_04', 'chengdu', 'chengdu', 'chengdu', 'intra', 'cd_jrc', 'cd_xp', '西南-西北绕城射线'),

    ('cd_05', 'chengdu', 'chengdu', 'chengdu', 'intra', 'cd_cxl', 'cd_lqy', '中心-东部射线'),

    ('cd_06', 'chengdu', 'chengdu', 'chengdu', 'intra', 'cd_jrc', 'cd_wj', '南-西跨区射线'),

    ('cd_07', 'chengdu', 'chengdu', 'chengdu', 'intra', 'cd_cdz', 'cd_qywd', '东西穿城主轴'),

    ('cd_08', 'chengdu', 'chengdu', 'chengdu', 'intra', 'cd_tfrjy', 'cd_xd', '南北纵贯全城'),

    ('tj_01', 'tianjin', 'tianjin', 'tianjin', 'intra', 'tj_bjd', 'tj_tjnz', '中心城-西南射线'),

    ('tj_02', 'tianjin', 'tianjin', 'tianjin', 'intra', 'tj_bjd', 'tj_yjb', '津滨双城核心高速'),

    ('tj_03', 'tianjin', 'tianjin', 'tianjin', 'intra', 'tj_nkdx', 'tj_bhjc', '西-东跨城快速'),

    ('tj_04', 'tianjin', 'tianjin', 'tianjin', 'intra', 'tj_tjxz', 'tj_mj', '南北跨海河主轴'),

    ('tj_05', 'tianjin', 'tianjin', 'tianjin', 'intra', 'tj_xbl', 'tj_wq', '中心城-武清高速'),

    ('tj_06', 'tianjin', 'tianjin', 'tianjin', 'intra', 'tj_tjz', 'tj_zbz', '中心-西郊通勤'),

    ('tj_07', 'tianjin', 'tianjin', 'tianjin', 'intra', 'tj_ht', 'tj_hdwd', '西南-东穿城轴'),

    ('tj_08', 'tianjin', 'tianjin', 'tianjin', 'intra', 'tj_yjb', 'tj_stc', '滨海新区内部纵轴'),

    ('dl_01', 'dalian', 'dalian', 'dalian', 'intra', 'dl_qnwb', 'dl_gxyq', '中山路/黄河路东西主轴'),

    ('dl_02', 'dalian', 'dalian', 'dalian', 'intra', 'dl_qnwb', 'dl_zszjc', '中心-周水子机场'),

    ('dl_03', 'dalian', 'dalian', 'dalian', 'intra', 'dl_xal', 'dl_hngc', '南北核心拥堵主轴'),

    ('dl_04', 'dalian', 'dalian', 'dalian', 'intra', 'dl_xhgc', 'dl_jz', '主城-金普新区纵轴'),

    ('dl_05', 'dalian', 'dalian', 'dalian', 'intra', 'dl_dg', 'dl_gxyq', '星海湾跨海大桥东西贯通'),

    ('dl_06', 'dalian', 'dalian', 'dalian', 'intra', 'dl_dlbz', 'dl_qnwb', '北部枢纽-主城'),

    ('dl_07', 'dalian', 'dalian', 'dalian', 'intra', 'dl_gxyq', 'dl_ls', '西南半岛长距射线'),

    ('dl_08', 'dalian', 'dalian', 'dalian', 'intra', 'dl_rmgc', 'dl_qs', '主城-北郊大型居住区'),

    ('dl_09', 'dalian', 'dalian', 'dalian', 'intra', 'dl_dg', 'dl_syw', '大连湾海底隧道跨海通道'),

    ('qd_01', 'qingdao', 'qingdao', 'qingdao', 'intra', 'qd_wsgc', 'qd_hdtdw', '胶州湾海底隧道'),

    ('qd_02', 'qingdao', 'qingdao', 'qingdao', 'intra', 'qd_wsgc', 'qd_jdjc', '主城-胶东机场高速'),

    ('qd_03', 'qingdao', 'qingdao', 'qingdao', 'intra', 'qd_td', 'qd_jjl', '老城-崂山金融区'),

    ('qd_04', 'qingdao', 'qingdao', 'qingdao', 'intra', 'qd_wsgc', 'qd_cy', '主城-城阳纵轴'),

    ('qd_05', 'qingdao', 'qingdao', 'qingdao', 'intra', 'qd_qdbz', 'qd_wsgc', '环湾大道南北主轴'),

    ('qd_06', 'qingdao', 'qingdao', 'qingdao', 'intra', 'qd_hdcjl', 'qd_cy', '胶州湾跨海大桥'),

    ('qd_07', 'qingdao', 'qingdao', 'qingdao', 'intra', 'qd_zq', 'qd_lc', '老城-李沧南北主轴'),

    ('qd_08', 'qingdao', 'qingdao', 'qingdao', 'intra', 'qd_jjl', 'qd_jm', '东-北远郊射线'),

    ('bj_01', 'beijing', 'beijing', 'beijing', 'intra', 'bj_zgc', 'bj_gm', '西北-东南核心环路穿城轴'),

    ('bj_02', 'beijing', 'beijing', 'beijing', 'intra', 'bj_hlg', 'bj_zgc', '京藏高速G6强潮汐'),

    ('bj_03', 'beijing', 'beijing', 'beijing', 'intra', 'bj_tty', 'bj_gm', '立汤路-北苑路南北强潮汐'),

    ('bj_04', 'beijing', 'beijing', 'beijing', 'intra', 'bj_tzby', 'bj_gm', '京通快速东西潮汐'),

    ('bj_05', 'beijing', 'beijing', 'beijing', 'intra', 'bj_wj', 'bj_jrj', '东北-西二环核心跨城'),

    ('bj_06', 'beijing', 'beijing', 'beijing', 'intra', 'bj_yz', 'bj_gm', '东南产业-CBD潮汐'),

    ('bj_07', 'beijing', 'beijing', 'beijing', 'intra', 'bj_dxhc', 'bj_xd', '京开高速南部强潮汐'),

    ('bj_08', 'beijing', 'beijing', 'beijing', 'intra', 'bj_cp', 'bj_x2q', '北部远郊新城-软件园射线'),

    ('bj_09', 'beijing', 'beijing', 'beijing', 'intra', 'bj_fs', 'bj_jrj', '京港澳高速G4西南射线'),

    ('bj_10', 'beijing', 'beijing', 'beijing', 'intra', 'bj_gm', 'bj_sdjc', '机场高速枢纽射线'),

    ('bj_11', 'beijing', 'beijing', 'beijing', 'intra', 'bj_sgy', 'bj_sd', '石景山首钢园-西五环/阜石路-上地通勤轴'),

]
