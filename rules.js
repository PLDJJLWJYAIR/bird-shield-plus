// This script runs in the extension's isolated world, never in X's page context.
const Feather = (() => {
  'use strict';
  const defaults = Object.freeze({
    enabled: true, template: 'fold', threshold: 70, showScores: true, crypto: 'fold',
    marketing: 'fold', marketingThreshold: 70, localModel: true, learning: false,
    trends: 'fold', copies: 'fold', voice: 'hint', videoReview: false, quick: true
  });

  const clean = s => s.normalize('NFKC').toLowerCase()
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '');
  const software = /skills?|agents?|开源|開源|github|工作流|vibecoding|[编編]程|[插外]件|工具|[项項]目|[仓倉][库庫]|pstack/u;
  const recommendation = /太好用|[强強]烈推[荐薦]|值得(?:一[试試]|收藏|入手)|[赶趕][紧緊](?:收藏|去[试試])|直接(?:套用|照抄|抄作[业業])|必[装裝看备備]|神[器作]|[惊驚][艳艷]|震撼|封神|[颠顛]覆|[亲親][测測].{0,10}(?:好用|好使)|推[薦荐][给給]大家/u;

  function grade(evidence) {
    const score = Math.min(100, evidence.reduce((sum,item) => sum + item.points,0));
    const level = score >= 70 ? '强' : score >= 40 ? '中' : score ? '弱' : '未命中';
    return {score, level, evidence};
  }

  // Shared wording cues, with separate weights for phrasing and attention bait.
  // Only use quotes for corroboration, never append them to the main text.
  function openingSignals(raw, quoteText = '') {
    const s = clean(raw.slice(0,650)).replace(/\s/g,'').replace(/[❗❕]\ufe0f?/gu,'!');
    const signals = [];
    if (!/\p{Script=Han}/u.test(s)) return signals;
    const add = (label,style,marketing) => signals.push({label,style,marketing});
    const first = s.slice(0,65);
    const mark = /^[^。!?,;:]{0,22}?(!+|\.{3,})/u.exec(first);
    // Punctuation by itself says nothing about a caption or daily update.
    const alarm = /太[吓嚇]人|太可怕|太离谱|太離譜|[吓嚇]死|震[惊驚]|炸[锅鍋]了|出大事|重磅|万万没想到|萬萬沒想到|不敢相信|不得了|(?:竟然|居然)[这這][么麼]/u.test(first);
    const stall = /^[!。“「"]*(?:等等|等一下|等下|先[别別]划|[别別]急|且慢|停一下|你敢信|[听聽]我[说說]|注意看)(?:!|\.{3})/u.test(first);
    if (mark && (alarm || stall) && s.length >= 16 && !/(?:避坑|避雷).{0,20}血[泪淚]史/u.test(first)) {
      const pause = mark[1][0] === '.';
      add(pause ? '开场省略号' : '开场感叹号',8,12);
      add(stall ? '叫停式开场' : '惊吓式标题',20,32);
      if (/!{2}|![^。!?]{1,28}!/u.test(first)) add('开场反复感叹',12,26);
      if (alarm && /(?:研究|[专專]家|[数數][据據]).{0,6}(?:[发發][现現]|指出|[显顯]示|[证證]明)/u.test(s)) add('惊叹后引述研究',12,10);
      if (/(?:答案|原因|真相)很(?:清楚|明[显顯]|[简簡][单單])|[问問][题題]出在/u.test(s)) add('直接给出定论',18,14);
      if (/(?:要知道|你要明白|很多人不知道|你可能不知道)/u.test(s)) add('「要知道」式铺垫',14,14);
      if (/(?:照|按)[这這][个個](?:速度|[趋趨][势勢]|[节節]奏)|再[过過].{1,6}年/u.test(s)) add('按趋势预言',14,14);
      if (/真到那天|到[时時]候[谁誰]|[谁誰][还還](?:会|會|要|敢|愿|願|守|用)|是不是也能/u.test(s)) add('反问式推演',14,10);
    }

    const question = /^[^。!?]{2,30}\?/u.test(first);
    if (question && /(?:[别別]的|其他|其它).{0,7}?(?:不清楚|不知道|不懂|不[说說])[,。;]?(?:但是?|可我|不[过過]).{0,6}?(?:知道|清楚|明白|确定|確定)/u.test(s.slice(0,110))) {
      add('先设问再自答',26,32);
      add('「别的不清楚，但我知道」式转折',18,20);
      if (/(?:我就|咱就|先|[这這]里)不(?:提|[说說])了|你跟我[说說]/u.test(s)) add('口语化转场',14,10);
      if (/至[于於].{1,35}(?:另[说說]|另当别论|另當別論)|能不.{1,8}[吗嗎]\?/u.test(s)) add('反问或另说式收尾',14,14);
    }

    const authority = /老[总總板闆]|[总總]裁|[领領][导導]|董事[长長]|富豪|[总總][经經]理|富翁|大佬/u.test(first);
    const worker = /普工|保安|[员員]工|打工人|工人|[门門][卫衛]|[实實][习習]生|清[洁潔]工|服[务務][员員]/u.test(first);
    if (authority && worker && /(?:[质質][问問]|反[问問]|怒斥|怒[骂罵]|吼道|冷笑|回[怼懟]|[说說]道|[问問]道)[:“「"]/u.test(s)) {
      add('身份反差与冲突对白',22,28);
      if (/知道我是[谁誰]|你算老[几幾]|有本事|有能耐|你[爱愛][谁誰][谁誰]|[关關]你.{0,3}事/u.test(s)) add('挑衅式对白',18,24);
      if (/懵[逼了圈]|[愣楞]住|傻眼|目瞪口呆|[当當][场場].{0,8}(?:[开開]除|[辞辭]退|道歉)|直接.{0,6}[开開]除/u.test(s)) add('戏剧化反应或结局',20,26);
    }
    productSignals(s, add);
    audienceSignals(s, add);
    tutorialSignals(s, add);
    toolSignals(s, quoteText, add);
    launchSignals(s, add);
    if (!signals.length && software.test(s) && recommendation.test(s) && !/不推[荐薦]|并不|並不|避雷|[劝勸]退/u.test(s)) {
      add('工具推荐措辞',0,20);
    }
    // Include later sections even when the successful case alone fills a preview.
    guideSignals(clean(raw.slice(0,4000)).replace(/\s/g,''),add);
    return signals;
  }

  // Each stage contributes at most once, regardless of the number of platforms.
  // No hard-coded people or products. A sales report alone is not a tutorial.
  function guideSignals(s, add) {
    const intro = s.slice(0,320);
    const sales = /(?:[售卖賣]出|[销銷]量|流水|[营營]收|[销銷]售[额額]|[净淨]利[润潤]|收入|[赚賺]了?)(?:[达到達至超破约約近共了为為有:]|突破|超[过過]|高[达達]){0,4}[$¥]?\d[\d,.]{0,12}(?:[万萬亿億千]|美元|人民[币幣]|元|份|套|件|[单單])/u.test(intro);
    const endorsement = sales && /(?:[转轉][发發]|[点點][赞讚]|力推|推[荐薦])了/u.test(intro.slice(0,110));
    const easy = /(?:普通人|小白|新手|零基[础礎]|非[专專][业業]).{0,8}(?:也能|都能|也可以|就能|都可以)|(?:不[会會]|不用|[无無]需|不懂)(?:[写寫])?(?:代[码碼]|[编編]程)|(?:零|0)[门門][槛檻]/u.test(s);
    const list = /(?:\d{1,2}|[二两兩三四五六七八九十几幾多])(?:[个個款家种種大套])?(?:[国國][内內外]|主流|[热熱][门門]|好用|免[费費]|ai){0,3}(?:平台|渠道|工具|网站|網站|副[业業]|[项項]目|方法|途[径徑]|[软軟]件|app)/u.test(s);
    const shortlist = list && /(?:最?值得.{0,6}上手|首[选選]|[优優]先[级級]|推[荐薦]|[盘盤](?:[点點]|一遍)|整理|[汇彙]总|清[单單]|[实實][测測]|[对對]比|[排榜]名|排行榜)/u.test(s);
    const steps = /(?:怎[么麼]|如何)(?:上手|接入|入[门門]|[开開]始|操作)|(?:操作|接入|上手|[实實]操)(?:步[骤驟]|流程|教程)/u.test(s) &&
      /申[请請](?:[资資]格|入[驻駐]|[账帳][号號])|安[装裝]|注[册冊]|上[传傳]|提交|(?:→|➡|->).{1,55}(?:→|➡|->)/u.test(s);
    const profit = /[变變][现現]|[涨漲]粉引流|[广廣]告分成|品牌商[单單]|[带帶][货貨]佣金|接[单單][赚賺][钱錢]|[赚賺][钱錢]攻略/u.test(s);
    if (!shortlist && !steps && !profit && !(sales && (easy || endorsement))) return;
    if (/(?:不要|[别別]|切勿)(?:相信|跟[风風]|照搬|上[当當])|警惕.{0,12}(?:[骗騙]|套路)|(?:纯属|就是|都是|全是)[骗騙]局/u.test(s)) return;
    if (endorsement) add('以转发或推荐为案例背书',0,8);
    if (sales) add('突出销量或收入数字',0,14);
    if (easy) add('强调普通人也能复制',0,12);
    if (shortlist) add('筛选并推荐多个平台或工具',0,16);
    if (steps && (shortlist || profit || sales)) add('给出上手操作路径',0,12);
    if (profit && (shortlist || steps || sales || easy)) add('引向变现或引流',0,20);
  }

  // Detect standalone pitches before any history exists. See RULE_SOURCES.md.
  function launchSignals(s, add) {
    const intro = s.slice(0,220);
    if (!/(?:开源|開源|github|工具|[项項]目|skills?|agent|插件|工作流|[仓倉][库庫])/u.test(intro)) return;
    const easy = /(?:用法|操作|上手|安装|安裝).{0,5}(?:超|很|非常|特[别別])?[简簡][单單]|[门門][槛檻].{0,6}低|[谁誰]都(?:能|可以)上手|零[门門][槛檻]/u.test(intro);
    const trial = /(?:用上|[试試]了|[体體][验驗]了|用完|[试試]用|上手了).{0,45}(?:震撼|[惊驚][艳艷]|新世界|[颠顛]覆|[惊驚]呆|相[见見]恨晚|太好用)/u.test(intro);
    const steps = /(?:就|只需|只要|只用|分|共)?[一二两兩三四五六七八九十1-9][个個]?步(?:[骤驟])?[!:,。]|[1一][.、\ufe0f\u20e3]{1,2}(?:安[装裝]|下[载載]|打[开開]|[导導]入)/u.test(intro);
    if (trial && easy && steps) {
      add('试用后惊叹式推荐',12,22);
      add('强调简单并预告步骤',14,26);
      if (/安[装裝]|命令行|[输輸]入|复制|複製|一[键鍵][导導]入/u.test(s)) add('接入安装或操作指引',0,24);
      if (/(?:打包|封[装裝]|整合|集成).{0,10}(?:skill|工具|插件)|新世界的大[门門]/u.test(s)) add('从惊叹转向功能包装',14,8);
    }

    const chart = /(?:github|开源|開源|[项項]目).{0,22}(?:榜首|登[顶頂]|霸榜|[热熱]榜|[热熱][门門]榜|trending|排行榜|排名第一)/u.test(intro);
    const features = /[一二三四五六七八九十\d](?:件事|大功能|[个個]功能|[个個]目[标標]|大亮[点點])(?:情|去)?[:。!,]|(?:功能|亮[点點])(?:包括|如下)?:/u.test(s);
    if (chart && (easy || features)) {
      add('借开源榜单为项目背书',8,24);
      if (easy) add('强调人人可上手',10,18);
      if (features) add('预告并列举项目卖点',14,18);
      if (/[从從]零(?:[写寫]|搭|打造|[开開][发發])|[纯純]自研|自主研[发發]|不依[赖賴].{0,8}框架/u.test(s)) add('突出从零自研',8,16);
    }

    const contrast = /(?:大家|[别別]人|所有人|大多[数數]人)[还還]在.{2,40}(?:[却卻]|反而)(?:在|已[经經]|只)?/u.test(intro);
    const few = /(?:只需(?:要)?|只用|就用|只留|只保留).{0,4}[一二三四五六七八九十\d][个個]?(?:核心|[关關][键鍵]|基[础礎])?(?:skills?|工具|插件|指令)/u.test(intro);
    if (contrast && few) {
      add('用大众做法反衬少数人',18,20);
      add('用少数工具承诺效果',14,18);
      if (/直接套|照搬|照抄|通用|[学學]到了|人人可用/u.test(intro)) add('宣称可以直接套用',12,20);
      if (/[1一][.、)]|\/[a-z][a-z0-9_-]{3,}/u.test(s)) add('分项拆解指令或工具',12,16);
    }
  }

  // A brand name, date, price or model on its own is not an endorsement.
  function productSignals(s, add) {
    const praise = /(?:全球|世界|行[业業]|[国國][际際])(?:公[认認])?(?:最|[数數]一[数數]二的?)?(?:[顶頂][级級尖]|[领領]先|高端|奢[华華])|[顶頂]奢|殿堂[级級]|[顶頂][级級]工[艺藝]/u.test(s);
    if (!praise) return;
    const history = /(?:[创創](?:立|建|始)|成立|始[于於]|[诞誕]生|[创創][办辦])[于於自]?(?:1[5-9]|20)\d{2}年|百年(?:老店|品牌|[历歷]史|[传傳]承)/u.test(s);
    const brand = /品牌(?:是|叫|[为為]|[来來]自|名[为為])|[这這]个牌子/u.test(s);
    const dealer = /[经經][销銷](?:商)?|(?:独家|[总總]|授[权權]|官方|指定)代理|[专專][柜櫃]有售|授[权權][门門]店/u.test(s);
    const model = /(?:型号|型號|款[号號]|[货貨][号號])[:是为為]?[a-z0-9-]{4,}|(?:[图圖]中|[视視][频頻]里|同款|[这這]款).{0,12}[a-z]{1,6}[-‐‑–]\d[a-z0-9-]{3,}/u.test(s);
    const priceHook = /^[^。?!]{0,18}(?:天[价價]|[几幾一二三四五六七八九十百\d]+[万萬千](?:元|块|塊|美元)?)[^。?!]{0,14}\?/u.test(s);
    if (!(history || brand) || !(dealer || model || priceHook)) return;
    add('顶级定位与品牌介绍',0,18);
    if (history) add('用创立年份或历史背书',0,12);
    if (dealer) add('给出经销或代理渠道',0,22);
    if (model) add('指明同款型号',0,12);
    if (priceHook) add('高价设问开场',0,14);
  }

  // Score the invitation and endorsement, not the speaker or their views.
  function audienceSignals(s, add) {
    const invite = /(?:大家|各位|朋友[们們]|你[们們]|都)(?:都|一定|快|[务務]必|要){0,3}(?:[来來]|去)?(?:[听聽][听聽]|看看|[听聽]完|看完|[围圍][观觀])/u.test(s.slice(0,45));
    if (!invite) return;
    const cheer = /(?:[说說][得的]|[讲講][得的])(?:太|真|特[别別]|非常)(?:好|[对對]|棒|精彩)|一[语語]道破|一[针針][见見]血|[说說]到.{0,5}心坎/u.test(s);
    const witness = /[亲親]身(?:[经經][历歷]|[体體][验驗]|[见見][证證])|[现現]身[说說]法|[亲親]口[讲講]述|[亲親][历歷]者|[过過][来來]人/u.test(s);
    const verdict = /值得(?:大家|我[们們])?(?:肯定|尊敬|深思|[点點][赞讚]|[转轉][发發]|[钦欽]佩)|[为為].{1,12}[点點][赞讚]|[说說]出.{0,6}心[声聲]/u.test(s);
    const interview = /街[头頭](?:[采採][访訪]|[访訪])|[访訪][谈談]中|[采採][访訪]中|[镜鏡][头頭]前|受[访訪]者/u.test(s);
    if (!(witness || interview) || !(cheer || verdict)) return;
    add('开场号召围观',0,20);
    if (cheer) add('先给出强烈赞许',0,16);
    if (witness) add('以亲历者身份背书',0,16);
    if (interview) add('引入采访片段',0,10);
    if (verdict) add('引导观众认同或点赞',0,16);
  }

  // Distinguish packaged "reveal" threads from changelogs and ordinary tutorials.
  // Numbers and publication alone do not imply a pitch or an AI writing style.
  function tutorialSignals(s, add) {
    const intro = s.slice(0,220);
    const reveal = /(?:配置|工作流|流程|方案|方法|[源原][码碼]|[仓倉][库庫]|教程|模板).{0,10}(?:公[开開]|曝光|[开開]源|放出)|(?:公[开開]|曝光|放出|揭秘).{0,14}(?:配置|工作流|流程|方案|方法|[源原][码碼]|[仓倉][库庫]|教程|模板)/u.test(intro);
    if (!reveal) return;
    const bundle = /(?:\d{1,3}|[一二三四五六七八九十两兩])(?:[个個套份条條])?(?:步[骤驟]|[开開]源[仓倉][库庫]|[仓倉][库庫]|模板|工具|工作流|技巧|[环環][节節])/u.test(intro);
    const teach = /(?:[给給]你|[帮幫]你|替你|一次性|手把手|[带帶]你).{0,6}(?:拆(?:解|明白|[开開])|[讲講](?:透|明白|清楚)|[说說]清楚|搞懂|学会|學會)|照[着著](?:抄|做)就/u.test(intro);
    const hype = /[卧臥]槽|万万[没沒]想到|(?:居然|竟然).{0,32}(?:公[开開]|放出)|太炸裂|最[夸誇][张張]的|直接封神/u.test(intro);
    if (!bundle || !(teach || hype)) return;
    add('以公开配置或方法吸引阅读',0,20);
    add('量化步骤或配套资源',0,16);
    if (hype) add('夸张式揭秘开场',0,16);
    if (teach) add('向读者承诺完整拆解',0,20);
    const growth = s.match(/[从從由]\d[\d,.]{0,12}[万萬人次天倍%]?(?:[涨漲]到|增至|升至|增加到|提升到|翻到)\d[\d,.]*/gu);
    if (growth?.length >= 2) add('连续展示增长数据',0,16);

    if (/(?:怎[么麼]|如何)[^,、。!?]{1,16}[、,](?:怎[么麼]|如何)[^,、。!?]{1,16}[、,](?:怎[么麼]|如何)/u.test(s)) add('连续三次同构设问',14,0);
    if (/(?:核心|精髓|[关關][键鍵])(?:就|只有|就是|只需)?一句[话話]:/u.test(s)) add('用一句话概括核心',14,0);
    if (/(?:[别別]|不要)[让讓].{1,32}[,。](?:而是)?要[让讓]/u.test(s)) add('「别让…要让…」对照口号',12,0);
    if (/(?:^|[!。:?”」])0?1[|、.][^\d][\s\S]{1,380}?0?2[|、.][^\d]/u.test(s)) add('连续编号式小标题',14,0);
  }

  // Require a combination of framing, subject and pitch. Mentioning AI,
  // sharing a command, or citing an English source alone is not evidence.
  function toolSignals(s, quoteText, add) {
    const intro = s.slice(0,120);
    const list = /(?:\d{1,2}|[一二三四五六七八九十两兩])(?:[个個种種款条條套项項])?(?:skills?|prompts?|工具|插件|技巧|提示[词詞]|工作流|神器|方法)/u.test(intro);
    const revealHook = /(?:秘[诀訣]|[绝絕]招|心法|[终終][于於]把.{0,18}(?:公[开開]|分享|放出)|原来只要|原来只需|只要掌握(?:以下)?|只需掌握(?:以下)?)/u.test(intro);
    const retell = /(?:[说說]了?[,:]|分享了|提到|看完.{0,8}我|整理成|翻[译譯]成中文|[他她][点點]破)/u.test(intro) ||
      (/(?:公[开開]|揭秘|放出|晒出|曝光|[开開]源)了?/u.test(intro) && (revealHook || /[卧臥]槽|太炸裂|重磅|手把手|直接抄|抄作[业業]|神器/u.test(intro)));
    const steps = /(?:[1-9]\ufe0f?\u20e3|[1-9][、)]|[1-9]\.(?!\d)|\/[a-z][a-z0-9_-]{3,})/u.test(s);
    if (list && retell && steps) {
      add('转述他人的工具清单',14,18);
      add('数量预告后分项讲解',14,18);
      if (revealHook) add('以秘诀或门槛预告引出清单',12,14);
      if (/[点點]破|真正[该該]|[颠顛]覆|[过過][时時]了?|看完我.{0,24}(?:[关關删刪]掉|卸[载載])/u.test(s)) add('先否定旧做法再揭示诀窍',16,16);
      if (/(?:教|[让讓])(?:ai)?(?:替你|你)|[帮幫]你|[为為]你|照着做/u.test(s)) add('面向读者承诺用途',12,18);
      if (quoteText) {
        const quote = clean(quoteText.slice(0,1000));
        const commands = new Set(quote.match(/\/[a-z][a-z0-9_-]{3,}/g));
        if (/(?:\b[a-z]{2,}\b\s*){4}/u.test(quote) &&
            s.match(/\/[a-z][a-z0-9_-]{3,}/g)?.some(term => commands.has(term))) {
          add('英文引用与主文出现同名指令',0,10);
        }
      }
    }

    const tool = /(?:[开開][发發]|搭建|打造|做|[写寫]|搭了).{0,22}(?:工具|插件|平台|系[统統]|助手|面板|[应應]用|app|网站|[机機]器人)/u.test(s);
    const easy = /[门門][槛檻].{0,8}低|零基[础礎]|不用[写寫]代[码碼]|小白也能/u.test(s);
    const crowd = /(?:大家|[许許]多人|很多人|不少人|好多人).{0,9}(?:感[兴興]趣|私信|[问問]我|想要|求[链鏈]接)/u.test(s);
    const hook = /(?:很多人|大多[数數]人|不少人)(?:可能)?[还還]?(?:[没沒]有?|未)(?:意[识識]到|[发發][现現]|知道)/u.test(intro);
    if (tool && (easy || crowd) && (hook || (easy && crowd))) {
      add('介绍自制工具',8,14);
      if (hook) add('「很多人还没意识到」式铺垫',18,16);
      if (easy) add('强调低门槛',14,18);
      if (crowd) add('以他人兴趣为卖点',16,22);
      if (/截[图圖]|演示|展示|[实實][测測]/u.test(s)) add('配合展示使用效果',6,10);
    }
  }

  // Short-post adaptation of SlopLint and the two Chinese editing guides
  // (see RULE_SOURCES.md). Only combine independent families, never a word count.
  function styleClusters(s) {
    if (!/\p{Script=Han}/u.test(s)) return [];
    const cues = [];
    const hit = (label,points) => cues.push({label,points});
    if (/^\s*(?:随[着著]|隨著).{1,20}(?:迅速|快速|不断|持[续續]|高速|蓬勃|[飞飛]速)?[发發]展[,。]|^\s*(?:在[当當]今(?:社会|社會|[这這][个個].{1,12}时代)|[众眾]所周知)[,。]/u.test(s)) {
      hit('泛化的时代背景开场',14);
    }
    if (/(?:以下[几幾][个個]?(?:方面|[点點种種])|具体如下|具體如下|主要(?:包括|分[为為]))[^!?。:\n]{0,8}:/u.test(s)) {
      hit('先预告再引出清单',16);
    }
    if (/(?:^|[\n。:])一[、.][\s\S]{1,140}?(?:\n|。)二[、.][\s\S]{1,140}?(?:\n|。)三[、.]/u.test(s)) {
      hit('连续中文序号小标题',12);
    }
    if (/[对對][于於].{1,24}[来來][说說].{0,90}(?:[这這]意味[着著]|然而)|(?:核心|[关關][键鍵]|答案|重[点點])是:.{1,110}(?:[这這]意味[着著]|[换換]言之)/su.test(s)) {
      hit('解释句式连续套用',16);
    }
    const jargon = new Set(s.match(/赋能|賦能|一站式|提[质質]增效|形成.{0,4}[闭閉][环環]|[构構]建.{0,6}生[态態]|全方位|深度融合|全面提升|降本增效|重塑.{0,6}格局/gu));
    if (jargon.size >= 2) hit('多种宣传用语叠加',20);
    if (/(?:[开開][启啟].{0,10}新篇章|注入.{0,6}新[动動]能|[标標]志[着著].{0,20}(?:新[时時]代|里程碑|新[阶階]段)|具有.{0,5}深[远遠]意[义義]|正在重塑|改[变變]游[戏戲][规規][则則]|改[写寫]行[业業]格局|[进進]入全新[阶階]段)/u.test(s)) {
      hit('拔高为宏大结论',18);
    }
    if (/(?:[总總]而言之|由此可[见見]|展望未[来來]|[总總]的[来來][说說])[,。:].{0,70}(?:拭目以待|未[来來]可期|更多可能|因人而[异異]|各有[优優]劣)/su.test(s.slice(-120))) {
      hit('通用总结式收尾',16);
    }
    // Look for formatting patterns independently of verification, links and revenue.
    const fields = new Set(s.match(/(?:适合谁|適合誰|适用人群|目标人群|怎么上手|如何上手|如何使用|上手方法|变现方式|变现|變現|缺点|缺點|优点|优缺点|费用|价格|入口|使用步骤|推荐理由):/gu));
    if (fields.size >= 3) hit('连续使用固定栏目 ×' + fields.size,18);
    if (/(?:标清|标注|整理|拆解|分为|包括|对比|列出).{0,12}[^\n+。]{1,12}\+[^\n+。]{1,12}\+[^\n+。]{1,12}/u.test(s)) hit('用加号预告多个栏目',16);
    if (/(?:→|➡|->)[^\n。]{1,50}(?:→|➡|->)[^\n。]{1,50}(?:→|➡|->)/u.test(s)) hit('箭头串联多步流程',12);
    if (s.length >= 32 && cues.length >= 2) return cues;
    return jargon.size >= 3 ? [{label:'至少三种宣传用语密集出现',points:10}] : [];
  }

  // Score a family once; density and repeated use are separate, capped cues.
  const voicePatterns = [
    ['顿悟式表达',10,/(?:突然|忽然|猛然)意[识識]到|[终終][于於](?:想|弄|搞)明白了?|直到(?:今天|[现現]在|那一刻)我才(?:[发發][现現]|明白|懂|知道|意[识識]到)|恍然大悟|猛然[惊驚]醒|(?:彻底|完全)[改变變]了我.{0,6}(?:思路|[认認]知|看法)/u],
    ['认知优越式概括',16,/(?:9\d(?:\.\d+)?%|百分之九十[一二三四五六七八九]?)的人(?:都|可能)?(?:不知|[没沒]意[识識]到|不懂)|真正(?:[厉厲]害|[聪聰]明|[优優]秀|清醒|有本事)的人|高手[和与與跟]普通人(?:之[间間])?的(?:[区區][别別]|差距)|[这這]才是普通人.{0,10}(?:[关關][键鍵]|秘[诀訣]|出路)/u],
    ['套近乎式预告',12,/[说說][句个個]?(?:可能)?(?:有[点點])?扎心(?:的|[话話])|[讲講说說][个個](?:残酷|殘酷)的?[事現现][实實]|(?:可能|也[许許])[会會]?(?:因此)?得罪(?:很多|不少)人/u],
    ['抽象拔高',14,/把[时時][间間][线線]拉[长長]|跳出[这這][个個][维維]度|重新定[义義]|[认認]知[跃躍][迁遷]|升[维維]思考|降[维維]打[击擊]|底[层層]范式|[结結]构性[红紅]利|代[际際]差/u],
    ['放大震惊感',14,/细思极恐|細思極恐|[后後]背[发發][凉涼]|[彻徹]底[颠顛]覆了?我(?:的)?[认認]知|推[开開]了?.{0,18}新世界的大[门門]/u],
    ['强调或悬停口吻',10,/[这這](?:一[点點])?很重要|[仅僅]此而已|答案藏在[细細][节節]里|接下[来來]才是(?:重[点點]|[关關][键鍵])|真正(?:值[钱錢]|核心|致命)的(?:是|在于)/u]
  ];

  // Only the Chinese author's numbered adaptation earns points. Don't import
  // the source's own style, or infer translation from an English quote alone.
  function packagedQuote(s, quoteText) {
    if (!quoteText || !/\p{Script=Han}/u.test(s)) return false;
    const quote = clean(quoteText.slice(0,1000));
    if ((quote.match(/\b[a-z]{2,}\b/g) || []).length < 5) return false;
    const retell = /[总總][结結]|[归歸][纳納]|[整梳]理|提[炼煉]|拆解|方法[论論]|[翻译譯]成中文|[他她](?:[说說]|[认認][为為]|[点點]破)|[说說]了?[,:]|分享了|公[开開]了?|揭秘|直接套/u.test(s);
    const numbered = /(?:^|[\n:。!])(?:[1-9](?:\.(?!\d)|[、)]|\ufe0f?\u20e3)|[一二三]、)/u.test(s);
    if (!retell || !numbered) return false;
    const commands = new Set(quote.match(/\/[a-z][a-z0-9_-]{3,}/g));
    const shared = s.match(/\/[a-z][a-z0-9_-]{3,}/g)?.some(token => commands.has(token));
    return shared || /(?:[译譯]成中文|[总總][结結]成|提[炼煉]出|整理成|拆解[成为為]|方法[论論]|原文.{0,8}要[点點])/u.test(s);
  }

  // Count runs rather than rewarding every line. Tables and repeated copies
  // of a single line aren't prose. Sentence openers approximate parallelism.
  function rhythm(s, evidence) {
    const prose = line => !/^[$@#\d/]|^[一二三四五六七八九十]+[、.]|https?:|[=<>]/u.test(line) && /\p{Script=Han}{3}/u.test(line);
    const lines = s.split(/\n+/u);
    const sentences = s.split(/[。!?;\n]+/u);
    function hasRun(parts, size, match) {
      let run = [];
      for (const part of parts) {
        if (!prose(part)) { run = []; continue; }
        run.push(part);
        if (run.length > size) run.shift();
        if (run.length === size && new Set(run).size === size && match(run)) return true;
      }
      return false;
    }
    const opener = part => /^(?:[我你他她它别別再要先让讓把不越能从從]\p{Script=Han}|大家|普通人|高手|真正|每[个個]|有的人|有人|如果|[当當]你|[没沒]有|[学學][会會]|只有|哪怕|[无無][论論]|既要|越是)/u.exec(part)?.[0];
    const parallel = hasRun(sentences,3,run => {
      const key = opener(run[0]);
      return key && run.every(x => x.length >= 5 && x.length <= 65 && opener(x) === key);
    });
    if (parallel) evidence.push({label:'连续三句重复开头',points:16});
    if (hasRun(sentences,4,run=>run.every(x=>x.length >= 4 && x.length <= 12))) {
      evidence.push({label:'连续四个短句',points:8});
    }
    if (hasRun(lines,4,run=>{
      const lengths=run.map(x=>x.length);
      const min=Math.min(...lengths);
      return min >= 12 && Math.max(...lengths) <= min * 1.2;
    })) evidence.push({label:'四段篇幅高度一致',points:8});
  }

  function wording(s, patterns, evidence) {
    const hits = [];
    let repeated = false;
    let parts;
    for (const [label,points,pattern] of patterns) {
      let phrase;
      for (const hit of s.matchAll(new RegExp(pattern.source,pattern.flags+'g'))) {
        phrase ??= hit[0];
        hits.push({at:hit.index,pattern});
      }
      if (!phrase) continue;
      const sample = phrase.length > 16 ? phrase.slice(0,7) + '…' + phrase.slice(-6) : phrase;
      evidence.push({label:label + '「' + sample + '」',points});
      // Repetition must span sentences, not a string of synonyms.
      if (!repeated) {
        const distinct = new Set();
        parts ??= s.split(/[。!?;\n]+/u);
        for (const part of parts) {
          if (pattern.test(part)) distinct.add(part);
          if (distinct.size === 3) { repeated = true; break; }
        }
      }
    }
    hits.sort((a,b)=>a.at-b.at);
    const recent = new Map();
    for (const {at,pattern} of hits) {
      for (const [key,last] of recent) if (at-last >= 180) recent.delete(key);
      recent.set(pattern,at);
      if (recent.size >= 3) {
        evidence.push({label:'180 字内集中出现三类套话',points:12});
        break;
      }
    }
    if (repeated) evidence.push({label:'三句反复使用同类修辞',points:10});
  }

  // A style score, not the probability that a model wrote the text.
  function templateScore(raw, signals = openingSignals(raw), quoteText = '') {
    const s = clean(raw).replace(/[ \t　]/g, '');
    const count = re => (s.match(re) || []).length;
    const contrasts = s.match(/(?:并不是|並不是|(?<!是)不是|并非|並非|不在于|不在於|不只是|不僅是|不仅是|与其说|與其說)[^。!?;]{1,65}?(?:反而是|而是|却是|卻是|不如说|不如說|,是(?!不是)(?=[\p{L}\p{N}]))/gu) || [];
    const pairs = contrasts.length;
    const triple = /(?:不是|并非|並非|不在于|不在於)[^。！？!?；;]{1,65}?而是[^。！？!?；;]{1,65}?(?:反而是|反倒是|更是)/u.test(s);
    const patterns = [
      /(?:你以为|你以為|很多人以为|大多数人以为|大多數人以為).{1,42}(?:其实|其實|实际上|實際上|真相)/u,
      /(?:底层逻辑|底層邏輯|本质上|本質上|真正拉开差距|真正拉開差距|背后的真相|背後的真相)/u,
      /(?:说白了|說白了|换句话说|換句話說|说到底|說到底|归根结底|歸根結底|一句话总结|一句話總結)/u,
      /(?:值得注意的是|不难发现|不難發現|综上所述|綜上所述|让我们一起来|讓我們一起來|在这个.{1,10}的时代)/u,
      /(?:请记住|請記住|看完你就懂了|看懂这|看懂這|建议收藏|建議收藏|条干货|條乾貨|普通人一定要|请仔细看完)/u,
      /(?:第一[、,:]|首先).{2,120}(?:第二[、,:]|其次).{2,120}(?:第三[、,:]|最后|最後)/su,
      /(?:^|\n)(?:[热熱冷]知[识識]|[敲划劃]重点|(?:一句[话話])?先[说說]结论)[:!,。]/u,
      /只要[^。?!！？；;]{2,65}?(?:即可|就能|就可以)/u,
      /你可能(?:还|還|从来|從來)?[没沒]有?(?:听过|聽過|听说过|聽說過|想过|想過|注意到)/u,
      /(?:是什[么麼]概念|意味[着著]什[么麼]|你敢相信[吗嗎]|答案很简单|真相[却卻]是|背后的原因很简单)/u,
      /(?:避坑|踩坑|避雷).{0,20}(?:血[泪淚]史|血[泪淚]教[训訓]|看完再|必看)/u,
      /(?:千万|千萬|一定)(?:不要|别|別)[^!。\n]{2,24}!/u
    ];
    const evidence = [];
    if (pairs) evidence.push({
      label:'对比句 ×' + pairs, points:pairs === 1 ? (contrasts[0].endsWith(',是') ? 12 : 31) : 76 + (pairs - 2) * 10
    });
    if (triple) evidence.push({label:'连续转折',points:44});
    wording(s,[...patterns.map(re=>['',14,re]),...voicePatterns],evidence);
    rhythm(s,evidence);
    if (packagedQuote(s,quoteText)) evidence.push({label:'英文引用配中文提炼和编号拆解',points:16});
    if (count(/(?:^|\n)(?:[1-9][.、)]|[①-⑨])/gu) >= 3) {
      evidence.push({label:'分点列举',points:8});
    }
    const styleSignals = signals.filter(item => item.style);
    for (const {label,style} of styleSignals) evidence.push({label,points:style});
    const clusters = styleClusters(s);
    evidence.push(...clusters);
    return {...grade(evidence),pairs,hooks:evidence.length,triple};
  }

  // Read destinations without requesting links or resolving redirects. A t.co
  // expansion already shown by X may point back to an internal post.
  function externalLink(href, title = '', label = '') {
    try {
      let url = new URL(href, 'https://x.com');
      if (url.hostname === 't.co') {
        if (/^https?:\/\//i.test(title)) url = new URL(title);
        else if (/^(?:https?:\/\/)?[\w.-]+\.[a-z]{2,}(?:\/|$)/i.test(label)) {
          url = new URL(/^https?:/i.test(label) ? label : 'https://' + label);
        }
      }
      if (!/^https?:$/.test(url.protocol) ||
          /(^|\.)(x\.com|twitter\.com|twimg\.com|twttr\.com)$/i.test(url.hostname)) return '';
      return url.origin + url.pathname.replace(/\/$/,'') + url.search;
    } catch { return ''; }
  }

  // Look for a missing step near the end of the visible story. A long post,
  // an unhappy experience or X's "Show more" alone isn't a marketing signal.
  function storyBait(s, truncated) {
    const tail = s.slice(-320);
    const mystery = /(?:做[对對]?|干|幹|改[变變]?|[说說]|回|[发發]|用|靠)[了完]?(?:[这這那]?[一1]|[这這那])(?:件事[情儿]?|句[话話]|[个個](?:[动動]作|[决決]定|方法|改[变變])|招|步)|[我他她](?:到底|究竟)(?:做|[说說])了什[么麼]/u;
    const act = mystery.exec(tail);
    if (!act) return null;
    const before = tail.slice(0,act.index);
    const after = tail.slice(act.index + act[0].length);
    const setback = /欺[凌负負]|霸凌|打[压壓]|排[挤擠]|冷落|孤立|嘲笑|羞辱|刁[难難]|看不起|瞧不起|不待[见見]|[爱愛]答不理|[没沒](?:有)?(?:人|[谁誰])?(?:肯|愿意|願意)?[帮幫]|拒[绝絕]|被裁|[负負][债債]|一[无無]所有/u.test(before);
    const payoff = /笑[脸臉]相迎|刮目相看|客客[气氣][气氣]|[态態]度.{0,8}?(?:[变變]|[转轉])|判若[两兩]人|主[动動](?:找|向|跟|[联聯][系絡]|道歉|示好)|[讨討]好我|巴[结結]我|再也[没沒]人敢|都[变變]了|翻身|逆[袭襲]|翻倍|[涨漲]薪|[惊驚]呆了|沉默了|改口了/u.exec(after);
    const next = /(?:下[一1]?|第[二2])[页頁条條篇集张張]|[点點](?:[开開]|[进進]去|[击擊]查看)|展[开開](?:全文|看)|[评評][论論][区區](?:[见見]|揭[晓曉])|欲知[后後][续續]|未完待[续續]|👇/u.exec(after);
    if (!(payoff && (setback || next || truncated)) && !(setback && next)) return null;

    // Reject a visible explanation between the vague act and the outcome,
    // or an answer given after it, including a newly expanded full text.
    const bridge = after.slice(0, payoff?.index ?? next.index);
    if (bridge.length > 32 || /[:—]|把|提交|[举舉][报報]|[报報]警/u.test(bridge)) return null;
    const clauses = bridge.split(/[,。!?;]+/u);
    const transition = /^(?:之?[后後]|[结結]果|[没沒]想到|[从從]此|第[二2]天|隔天|一夜之[间間]|然[后後]|竟然|[让讓]我意外的是|你猜怎么了)*$/u;
    if (clauses.slice(0,-1).some(part => !transition.test(part))) return null;
    if (/就是|其[实實]我|我只(?:是|不[过過])|我把|我向|我[说說]了?[:“「]|[“「『"]|(?:[这這那]件事|[这這那]句[话話]|方法|答案|做法|我做的|我[说說]的)(?:很[简簡][单單]|是|:)/u.test(after)) return null;
    if (payoff && !next) {
      const ending = after.slice(payoff.index + payoff[0].length);
      if (ending.length > 24 || /[。!,;:](?![我你猜]*(?:到底|究竟|做了什|想知道))[\p{L}\p{N}]{3}/u.test(ending)) return null;
    }
    return {setback, payoff:!!payoff, next:!!next};
  }

  // Pair percentages with nearby, distinct cashtags, not unrelated figures.
  function stockListSignals(plain, add) {
    if (!plain.includes('$') || !plain.includes('%')) return;
    const market = /美股|[港台臺a]股|股票|[个個]股|[罗羅]素|[纳納]斯[达達]克|[标標]普|[选選]股/u.test(plain);
    const ranking = /[涨漲跌]幅(?:排行|榜)|[涨漲跌]幅.{0,6}排名|[领領][涨漲跌]|霸榜|排名?前\s*\d|top\s*\d/u.test(plain);
    if (!market && !ranking) return;
    const tickers = new Set(), bigGains = new Set();
    for (const [,ticker,change] of plain.matchAll(/\$([a-z]{1,5}(?:\.[a-z])?)(?![\w])[^$%\n]{0,75}?([+-]?\d{1,5}(?:\.\d+)?)\s*%/gu)) {
      tickers.add(ticker);
      if (Number(change) >= 100) bigGains.add(ticker);
    }
    if (tickers.size < 3) return;
    add('股票代码配涨跌幅 ×' + tickers.size,26);
    if (ranking) add('排行榜式呈现',22);
    if (tickers.size >= 5) add('集中罗列多只股票',10);
    if (bigGains.size >= 3) add('多只涨幅达三位数',14);
    if (/[选選]股|[带帶]上[点點]|值得[关關]注|上[车車]|抄底|布局|[买買]入/u.test(plain)) add('选股或买入引导',12);
  }

  // Detect directional follow calls and hyped authority endorsements without
  // penalizing plain financial commentary or multiple tickers alone.
  function financeSignals(plain, add) {
    const hasTicker = /\$[a-z]{1,5}(?:\.[a-z])?(?![\w])/i.test(plain);
    const finContext = hasTicker || /美股|[港台臺a]股|[个個]股|牛股|妖股|大票|科技股|夜[盘盤]|[盘盤]前|[盘盤]后|板[块塊]|[龙龍][头頭]股|回踩|抄底|加[仓倉]|建[仓倉]/u.test(plain);
    if (!finContext) return;
    const s = plain.replace(/\s/g,'');
    if (/(?:不要|[别別])(?:跟[风風]|追高|[轻輕]信|接[盘盤])|小心接[盘盤]|割韭菜/u.test(s)) return;

    const direction = /(?:看好|直接看[涨漲]|看多|[抢搶]跑反[弹彈]|提前[抢搶]跑|主升浪|起[飞飛]|翻倍空[间間]|目[标標][价價]|必[涨漲]|[冲衝]高|爆[发發])/u.test(s);
    const condition = /(?:重[点點]盯|盯住|盯[紧緊]|密切[关關]注|一退[烧燒]|一[启啟][动動]|只要.{0,12}不破|回踩不破|站[稳穩]|放量突破|突破.{0,8}就)/u.test(s);
    const follow = /(?:不破就跟|直接跟|跟[进進]|上[车車]|埋伏|低吸|抄底|建[仓倉]|加[仓倉]|[冲衝]就完了|干就完了|[买買]入|布局)/u.test(s);
    if (follow && (direction || condition)) {
      if (direction) add('看涨或抢跑判断',18);
      if (condition) add('给出重点盯盘条件',16);
      add('给出跟单或介入指令',24);
    }

    const bigReturn = /(?:[涨漲]超|[涨漲]幅超|[暴大][涨漲]|翻了?|[涨漲]了)\s*(?:\d{3,}(?:\.\d+)?%|[二两兩三四五六七八九十\d]+倍)|(?:牛股|妖股|翻倍股|十倍股).{0,16}(?:\d{2,3}%|倍)|(?:\d{3,}(?:\.\d+)?%).{0,12}(?:牛股|妖股|翻倍股)/u.test(s);
    const authority = /(?:ceo|[创創]始人|掌[门門]人|董事[长長]|[华華][尔爾]街|[顶頂][级級]机构|基金[经經]理|大佬|[发發][声聲]者的分量)/iu.test(plain);
    const hypePraise = /(?:含金量[极極]高|[极極]其犀利|[极極]其震撼|[极極]度重磅|含金量拉[满滿]|必[读讀]|神[级級][预預]判|封神|干[货貨][满滿][满滿]|核心[结結][论論].{0,6}(?:[极極]其|非常|太)(?:犀利|震撼|炸裂))/u.test(s);
    if (hypePraise && ((bigReturn && authority) || (hasTicker && (bigReturn || authority)))) {
      if (bigReturn) add('强调高额历史涨幅',18);
      if (authority) add('借高管或权威背书',16);
      add('夸大评价行业预判',18);
    }
  }

  // Look for a sales pitch, not just popularity, a price or a question.
  // Adapted from the marketing-psychology and copywriting frameworks.
  function persuasionSignals(text, add, {offer, guide, urge, linked}) {
    const s = text.slice(0,2000);
    if (!/\p{Script=Han}/u.test(s)) return;
    const reply = /(?:[评評][论論](?:[区區])?|留言|回[复覆]|底下)(?:里|下方|我)?(?:打|敲|扣|[发發]|回[复覆]|留|输入|[输輸]入|刷)?[「“"'【:]?(?:[16]+|[关關][键鍵][词詞]|想要|[资資]料|清[单單]|模板|教程|[领領]取)|(?:[关關]注|[转轉][发發]|[点點][赞讚]).{0,12}(?:私信|[发發]你|[领領]取)|(?:私信|私[讯訊])(?:回[复覆]|[关關][键鍵][词詞]|[领領]取)|(?:[点點][开開]|戳|去看|看我|看)(?:我的?)?(?:主[页頁]|置[顶頂])(?:置[顶頂]|[链鏈]接|[领領]取|[报報]名)/u.test(s);
    const price = /(?:原[价價]|平[时時]要|市[场場][价價]|[价價]值)[:¥$￥]?\d.{0,24}(?:[现現][价價]|今天只要|到手|只[需要]|限[时時]|免费|免費|[现現]在只要)[:¥$￥]?(?:\d|免[费費])?/u.test(s);
    const scarce = /(?:[仅僅]限|[还還]剩|只剩|[仅僅]剩|限量|前)\d+[个個位名份](?:名[额額]|席位|粉[丝絲]|用[户戶]|朋友|可[领領]|免[费費])|(?:名[额額]|席位)(?:有限|不多|[仅僅]剩|只剩)|(?:今晚|今天|明天|午夜|本周).{0,8}(?:截止|下架|[涨漲][价價]|[关關][闭閉]通道)|[过過][时時]不候|[领領]完即止/u.test(s);
    const popular = /(?:已有|超[过過]|累[计計]|[已超近])\d+(?:\.\d+)?[万萬千]?(?:多|余|餘)?[名位个個]?(?:人|用[户戶]|[学學][员員]|伙伴).{0,8}(?:在用|使用|加入|[报報]名|[领領]取|复[购購]|受益|[购購][买買]|入[群营營])/u.test(s);
    const pain = /(?:[还還]在|是不是|有[没沒]有|你也|你是否).{0,28}(?:[烦煩][恼惱]|焦[虑慮]|[发發]愁|困[扰擾]|浪[费費]|搞不定|[头頭]疼|熬夜|手[动動]).{0,20}\?/u.test(s);
    const benefit = /(?:只需|只用|只要|每天|最快|短短)?\d+(?:天|周|[个個]?月|分[钟鐘]|小[时時])(?:就|即可|[帮幫]你|[轻輕]松|[内內]|就能|[让讓]你){0,3}(?:搞定|[学學]会|掌握|[赚賺]|翻倍|省下|生成|实现|[涨漲]粉|做完)|(?:一[键鍵]|[无無]需.{1,10}|再也不用).{0,8}(?:搞定|解决|解決|生成|[帮幫]你|[轻輕]松|手[动動])/u.test(s);
    const pitch = reply || guide || offer || price || linked;
    if (!pitch && !(popular && (scarce || benefit)) && !(pain && benefit)) return;
    if (reply && !guide) add('用互动或关键词引导领取',28);
    if (price) add('用原价对比促销价',24);
    if (scarce && !urge) add('用名额或期限催促',22);
    if (popular) add('用参与人数作背书',20);
    if (benefit) add('承诺短时间或低成本见效',22);
    if (pain && benefit) add('先问痛点再给解决方案',22);
  }

  // A warning may reproduce a sales pitch verbatim. Exclude only the
  // attributed example, leaving the author's own pitch before/after intact.
  function withoutScamExample(raw) {
    const lead = raw.slice(0,1600);
    // An unquoted example needs both an alert heading and an explicit end.
    const warning = /(?:反[诈詐](?:提醒|提示|警示)?|[骗騙]局示例)[:：][\s\S]{1,360}?(?:[这這](?:就是|是|都是)|属于|屬於)(?:典型的?)?(?:[骗騙]局|[诈詐][骗騙])/u.exec(lead);
    if (warning) return raw.slice(0,warning.index) + ' ' + raw.slice(warning.index + warning[0].length);
    if (!/(?:警惕|小心|[谨謹]防|防范|防範).{0,9}(?:[骗騙]|套路)|反[诈詐]|[骗騙]子.{0,120}(?:[别別]信|不要信|不要[点點]|[别別][点點])|(?:就是|都是|属于|屬於)[骗騙]局/u.test(lead)) return raw;
    const intro = /(?:[骗騙]子|[对對]方|[诈詐][骗騙]短信)(?:[会會]|[经經]常|通常)?(?:[说說]|[声聲][称稱]|[发發][来來]|[写寫]着)\s*[:：,，]?|(?:就是|都是|属于|屬於)[骗騙]局[:：]/u.exec(lead);
    if (!intro) return raw;
    const offset = intro.index + intro[0].length;
    const example = raw.slice(offset).match(/^\s*(?:「[^」]{1,400}」|“[^”]{1,400}”|"[^"]{1,400}"|[^「“"。；;\n]{1,240}(?=[。；;\n]|$))/u);
    return example ? raw.slice(0,offset) + ' ' + raw.slice(offset + example[0].length) : raw;
  }

  // A salary figure alone is not an ad. Require an earnings pitch, with
  // separate evidence for eligibility, recruiting and other people's results.
  function incomeSignals(text, add) {
    const s = text.slice(0,2000);
    const pay = /[时時月日年周]薪|[月日年周]入|[赚賺][钱錢到取了\d]|收入|佣金|[报報]酬|返[佣傭]|每小[时時]|元\/(?:小[时時]|天)/u;
    if (!pay.test(s)) return;
    const claim = s.split(/[。!?;]+/u).some(line => pay.test(line) &&
      /(?:最高|高[达達]|至少|保底|[轻輕][松鬆]|躺[赚賺]|[稳穩][赚賺]|[随隨]便|就能|即可).{0,14}(?:\d|[一二三四五六七八九十百千万萬])/u.test(line));
    const easy = /(?:每[个個]人|人人|小白|[谁誰]|新手|普通人)(?:都|也)?(?:能|可以|可)?(?:[轻輕][松鬆])?(?:蹭|上手|[赚賺]|[参參][与與加]|[领領]|做|[日月]入)|零[门門][槛檻]|[无無]需[经經][验驗]|有[手网網]就(?:能|行)/u.test(s);
    const invite = /(?:邀[请請]|拉|推[荐薦]|介[绍紹]).{0,8}(?:朋友|好友|新人|新用[户戶]|[奖獎][励勵]|返[佣傭]|提成)|[内內]推[奖獎]|拉人[头頭]|我的邀[请請][码碼]/u.test(s);
    const proof = /(?:朋友|好友|同事|[学學][员員]|群友|伙伴|身[边邊]的人).{0,24}(?:[赚賺]|收入|[月日周年]入|拿到|到[账賬]).{0,8}(?:\d|[四五六七八]位[数數]|[千万元萬])/u.test(s);
    if (!(claim || proof) || !(easy || invite || (claim && proof))) return;
    if (claim) add('高额或保底收入承诺',30);
    if (easy) add('强调人人可参与赚钱',20);
    if (invite) add('邀请好友或推荐奖励',25);
    if (proof) add('用身边人的收入背书',25);
  }

  function stripLinks(raw) {
    const urls = new Set();
    const plain = clean(raw).replace(
      /(?<![\w@.-])(?:https?:\/\/|www\.)[a-z0-9.-]+(?::\d+)?(?:[/?#][\w./?=&%+#~-]*)?|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:cn|com|net|org|ai|io|app|co|me|cc|xyz|dev)\b(?:[/?#][\w./?=&%+#~-]*)?/gu,
      part => {
        const url = externalLink(part.startsWith('http') ? part : 'https://' + part);
        if (url) urls.add(url);
        return ' ';
      });
    return {plain, urls};
  }

  function offerActionSignals(plain) {
    const negated = /(?:不要|别|別|切勿|千万别|千万不要|警惕|谨防|小心).{0,10}(?:相信|领|領|注册|註册|报名|報名|绑定|綁定|点|點|点击|點擊|上当|上當|参与|參與|薅)|(?:纯属|就是|都是|全是)(?:骗局|騙局|套路|坑|割韭菜)|(?:领不到|領不到|没领到|沒領到|骗人的|騙人的|假的|避雷|别信|別信)/u;
    const offerRe = /(?:免[费費]|白嫖|(?<!\d)0元|零元).{0,10}(?:[领領]取|[领領]用|[领領]到|[领領]|白拿|[获獲]得|送|[赠贈]送|[兑兌]换|[试試]用|额度|額度|会员|會員|时长|時長|token|算力|点[数數]|卡)|(?:[领領]取|[领領]用|[领領]到|[领領]|白拿|[赠贈]送|送).{0,12}(?:免[费費]|(?<!\d)0元|零元|福利|羊毛|优惠|優惠|额度|額度|算力|token|返[现現]|立减|立減|满减|滿減|折扣|会员|會員|体验|體驗)|(?:活动|活動|新年|周年|官方|平台|限时|限時|新人|新手).{0,6}(?:送|[赠贈]送|发放|發放|补贴|補貼).{0,14}(?:\d|额度|額度|福利|返[现現]|优惠|優惠|立减|立減|会员|會員|token)|(?:[大薅撸擼]羊毛|羊毛(?:活动|活動|福利|来[了啦])|满\d+减\d+|单笔最多减\d+|\d(?:\.\d)?折.{0,14}(?:返[现現]|立减|立減|省|无门[槛檻]|活動|活动))/u;
    const guideImperativeRe = /(?:必[须須]|需要|记得|記得|[务務]必|请|請|先|快去|赶紧|趕緊|马上去|立刻|立即|直接|点击|點擊|扫码|掃碼|去|戳).{0,4}(?:先)?(?:[报報]名|[注註][册冊]|[绑綁]定|[领領]取)/u;
    const guidePairRe = /(?:[注註][册冊]|登[录錄陸]|[报報]名|[绑綁]定).{0,24}(?:[领領]|拿|送|享|减|減|返|免[费費]|额度|額度|优惠|優惠|福利)|(?:[领領]取|拿|享|解锁|解鎖).{0,14}(?:必[须須]|需|先).{0,6}(?:[报報]名|[注註][册冊]|[绑綁]定)/u;
    const noFrictionRe = /(?:免[绑綁]卡|[无無]需[绑綁]卡|不用[绑綁]卡|不[绑綁]卡|永不[过過]期|[终終]身有效|永久有效|[无無][门門][槛檻](?:立减|立減|使用|满减|滿減|[,，。!！]?单笔|[,，。!！]?满|[,，。!！]?减|[,，。!！]?领)|叠[加享].{0,12}(?:返[现現]|折扣|优惠|優惠|立减|立減))/u;
    const actionStepsRe = /(?:下面是操作方法|操作方法如下|复制下面的(?:说明|說明|指令|提示[词詞]|步[骤驟])|照[着著]?[顺順]序完成|按步[骤驟]完成|每一步做完确认)/u;

    const clauses = plain.slice(0, 2000).split(/[。！？!?；;\n]+/u)
      .map(c => c.replace(/\s/g, '')).filter(Boolean);
    let offer = false, guide = false, noFriction = false, actionSteps = false;
    const activeClauses = [];
    const test = chunk => {
      if (!chunk || negated.test(chunk)) return false;
      if (offerRe.test(chunk)) offer = true;
      if (guideImperativeRe.test(chunk) || guidePairRe.test(chunk)) guide = true;
      if (noFrictionRe.test(chunk)) noFriction = true;
      if (actionStepsRe.test(chunk)) actionSteps = true;
      return true;
    };
    for (let i = 0; i < clauses.length; i++) {
      if (test(clauses[i])) activeClauses.push(clauses[i]);
      if (i + 1 < clauses.length) {
        const pair = clauses[i] + '。' + clauses[i + 1];
        if (pair.length <= 75) test(pair);
      }
    }
    return {offer, guide, noFriction, actionSteps, activeText: activeClauses.join('。')};
  }

  function textStats(raw) {
    const {plain} = stripLinks(raw);
    const rawLength = Array.from(raw.replace(/\s/gu, '')).length;
    const effectiveLength = (plain.match(/[\p{L}\p{N}]/gu) || []).length;
    return {rawLength, effectiveLength};
  }

  function marketingScore(raw, links = [], truncated = false, signals = openingSignals(raw), context = {}) {
    const ownCopy = withoutScamExample(raw);
    if (ownCopy !== raw) signals = openingSignals(ownCopy);
    const urls = new Set(links.filter(Boolean));
    const stripped = stripLinks(ownCopy);
    for (const url of stripped.urls) urls.add(url);
    const plain = stripped.plain;
    const {rawLength, effectiveLength: length} = textStats(ownCopy);
    if (context === true || context.platformAd) {
      return {...grade([{label:'X 页面标注为广告',points:100}]),length,rawLength,truncated:!!truncated,linkCount:urls.size,storyBait:false,platformAd:true};
    }
    const s = plain.replace(/\s/g,'');
    const evidence = [];
    const add = (label,points) => evidence.push({label, points});
    // Verified status alone is not a pitch. Never add the two length bonuses twice.
    const base = context.verified && length > 140 ? (length > 280 ? 10 : 5) : 0;
    if (base) add('蓝标长文 · 正文 ' + length + ' 字',base);
    for (const {label,marketing} of signals) if (marketing) add(label,marketing);
    stockListSignals(plain,add);
    financeSignals(plain,add);
    incomeSignals(s,add);
    if (urls.size) add('站外链接 ×' + urls.size, Math.min(30,18 + (urls.size-1)*6));
    if ([...urls].some(link => /[?&](?:ref(?:erral)?|aff(?:iliate)?(?:_?id)?|invite(?:_?code)?|promo_code)=./i.test(link))) {
      add('链接含推荐参数',28);
    }
    if (/(?:付费推广|付費推廣|商业合作|商業合作|品牌合作|广告合作|廣告合作|#[广廣]告|#ad\b|sponsoredby)/u.test(s)
        && !/(?:无|無|拒绝|不接|非)(?:任何)?(?:商业|商業|品牌|广告|廣告|付费|付費)/u.test(s)) add('推广声明',75);
    const semantic = offerActionSignals(plain);
    const activeS = semantic.activeText;
    const offer = semantic.offer || /(?:免费|免費|限时|限時|立即|每日|每天|一键|一鍵)(?:即可|可|免费|免費)?(?:[领領]取|[领領]用|[领領]到|[领領]券|[领領]福利|[领領]\d|[获獲]得|[赠贈]送|送|[兑兌]换|[试試]用)|零元[购購]|白嫖|(?<!\d)0元[领領]|[买買]一送一|优惠券|優惠券|折扣[码碼]|返[现現]|[优優]惠[码碼]|限[时時]免[费費]|新[人手]福利/u.test(activeS);
    const guide = semantic.guide || /(?:[点點][击擊](?:下方|[这這][里裡]|[链鏈]接|[连連]結|[领領]取|注册)|[扫掃][码碼]|[进進加]群|私信我|私[聊訊]我|加我微信|加微信|[链鏈]接[在见見]|主[页頁][链鏈]接|(?:邀[请請]|推[荐薦])码|[领領]券|立即下[单單]|立即[购購][买買]|[抢搶][购購]|[注註][册冊](?:即|就|送|[领領])|登[录錄陸][^。!?]{0,54}(?:即可|[领領]取)|[评評][论論][区區](?:[领領]|[见見]|置[顶頂]))/u.test(activeS);
    if (offer) add('赠送或优惠承诺',26);
    if (guide) add('引导操作',24);
    if (semantic.noFriction && (offer || guide)) add('零门槛或叠加福利条件',12);
    if (semantic.actionSteps && offer && guide) add('附带操作指引',8);
    if (urls.size && offer && !guide) add('福利附外链',16);
    if (offer && /\d+(?:[.,]\d+)?(?:[万萬亿億千百]|元|块|塊|折|%|[个個]|tokens?|[美港]元|美金|人民[币幣]|[天次月年])/u.test(activeS)) add('量化福利',12);

    const intro = s.slice(0,90);
    const hook = /避坑|避雷|[热熱冷]知[识識]:|必看|手把手|保姆[级級]|[无無]脑抄作业|不看后悔|赶紧收藏/u.test(intro);
    const drama = /血[泪淚]史|血[泪淚]教[训訓]|后悔没早|後悔沒早|踩过最大的坑|看完震惊|重磅[消爆]|再也不敢/u.test(intro);
    const urge = /(?:千万|千萬|一定)(?:不要|别|別)|最后机会|最後機會|[仅僅]剩\d|速[领領]|错过再等/u.test(activeS.slice(0,90));
    if (hook) add('吸睛标题',14);
    if (drama) add('情绪化叙事',16);
    if (urge) add('紧迫措辞',12);
    persuasionSignals(s,add,{offer,guide,urge,linked:urls.size > 0});
    if (hook || drama || urge || offer || guide || signals.length) {
      if (/(?:(?:🚨|🔥|👇|⚠️?|‼️?|💥|❗)\ufe0f?){2,}/u.test(intro)) add('重复醒目符号',8);
      if (/!{3,}/.test(intro)) add('连续感叹号',6);
    }
    if (hook && drama && urge) add('警示标题与催促叠加',10);
    const bait = storyBait(s,truncated);
    if (bait) {
      add('悬念引流：未交代关键做法',44);
      if (bait.setback) add('先铺垫困境',18);
      if (bait.payoff) add('只给出反转结果',16);
      if (bait.next) add('引导继续点击或翻页',18);
      else if (truncated) add('悬念处截断',12);
    }
    if (urls.size || offer || guide || (hook && drama)) {
      const shortLink = urls.size && length < 45;
      const weight = shortLink ? 10 : length >= 65 ? 8 : 4;
      if (weight > base) add(base ? '推广篇幅补足至 ' + weight + ' 分' :
        '正文 ' + length + ' 字' + (shortLink ? ' · 短文带链' : ''),weight-base);
    }
    return {...grade(evidence),length,rawLength,truncated:!!truncated,linkCount:urls.size,storyBait:!!bait};
  }

  // Require context for ambiguous terms such as ETH Zurich, SOL, U, 交易 or 空投.
  function cryptoTopic(s) {
    const names = /比特[币幣]|以太[坊币幣]|[币幣]圈|炒[币幣]|(?<!民|[货貨])[币幣][市价價]|[鏈链]上(?:交易|地址|[钱錢]包|[数數][据據]|[资資][产產]|[监監]控)|加密(?:[货貨][币幣]|[资資][产產]|市[场場]|交易)|(?:[虚虛][拟擬]|[稳穩]定|山寨|土狗|迷因|狗狗|大[饼餅]|meme)[币幣]|[数數][字位][货貨][币幣]|貔貅[盘盤]|合[约約][带帶跟][单單]|[撸擼]毛空投|代[币幣]|[发發][币幣]|[区區][块塊][链鏈]|(?<!民|[货貨])[币幣]安|[欧歐]易/iu;
    const symbols = /\b(?:btc|wbtc|usdt|usdc|bitcoin|ethereum|web3|binance|coinbase|okx|bybit|solana|defi|nfts?|memecoins?|crypto(?:currency|currencies)?|blockchain|dogecoin|altcoins?)\b|[$#](?:eth|sol|bnb|doge|xrp|pepe|trx|sui|ton|shib|ada|avax)\b|0x[a-f0-9]{40}\b/iu;
    const hit = s.match(names) || s.match(symbols);
    if (hit) return hit[0];
    const ticker = s.match(/\b(?:eth|sol|bnb|doge|xrp|pepe|trx|sui|shib|avax)\b/i);
    const terms = [
      /空投|撸毛|擼毛|打新|白名单|白名單|铭文|銘文|airdrop/,
      /[链鏈]上|钱包|錢包|交易所|主网|主網|测试网|測試網|质押|質押|跨[链鏈]|dex\b|token\b/,
      /[带帶]单|帶單|合[约約]|爆[仓倉]|[杠槓]杆|[抄]底|做[多空]|[开開][仓倉]|止盈|牛市|熊市|翻倍|百倍|[涨漲]幅|[币幣]种|回[调調]/,
      /(?:\d+[.,]?\d*)\s*(?:u\b|美元|美金|刀)|\$\s*\d|[大]饼|大餅|二饼|二餅|k[线線]/
    ].filter(re => re.test(s)).length;
    if (ticker && (terms || !/\beth\s+(?:zurich|zürich)|苏黎世|蘇黎世/i.test(s) && ticker[0] === 'eth')) return ticker[0];
    return terms >= 3 ? '币圈行情词组' : '';
  }

  // Name-only signals belong to the crypto switch. Do not promote names to
  // writing evidence, or mistake an isolated 0x prefix for a crypto account.
  function cryptoAccount(displayName = '', author = '') {
    const name = clean(displayName);
    const handle = clean(author).replace(/^@/,'');
    const terms = /[赌賭]狗|[币幣](?:宝|寶|圈|安|友|神|[链鏈]|[爷爺])|炒[币幣]|比特[币幣]|加密[货貨][币幣]|[欧歐]易|火[币幣]|合[约約][带帶][单單]|[撸擼]毛|[链鏈]上[猎獵]人|(?<![证證]券|股票|期[货貨]|[黄黃]金|金[属屬]|商品|[债債]券|外[汇匯])交易所/u;
    const brands = /binance|coinbase|bybit|kucoin|bitget|bitmart|bitfinex|bitmex|huobi|mexc|(?<![a-z])okx|greeks[.]?live|gate[.]io|uniswap|opensea|web3|crypto(?!graph)|bitcoin|ethereum/u;
    const symbols = /(?:^0x|^|[^a-z])(btc|usdt|usdc|bnb|nft|defi|htx|eth(?![\s_.-]*z[uü]rich))(?![a-z])/u;
    const word = terms.exec(name.replace(/\s+/gu,''))?.[0] || brands.exec(name)?.[0] || symbols.exec(name)?.[1];
    if (word) return '昵称含「' + word + '」';
    const tag = brands.exec(handle)?.[0] || symbols.exec(handle)?.[1];
    return tag ? '@账号含「' + tag + '」' : '';
  }

  function voiceClue(s) {
    const positive = /(?:ai|合成|人工[智知]能|机器|機器|智能|自动|自動|虚拟|虛擬|数字人|數字人)\s*(?:语音合成|語音合成|配音|旁白|解[说說]|[语語]音|朗[读讀]|[声聲]音|配的音|voice(?:over)?|narrat(?:or|ion))|[语語]音合成|[声聲]音[克複]隆|[文]字[转轉][语語]音|(?:配音|旁白|解[说說])\s*[:：由用是为為]?\s*(?:ai\b|剪映|elevenlabs|tts\b)|\b(?:text[- ]to[- ]speech|synthetic voice|elevenlabs|tts)\b/iu;
    const filtered = s.replace(/(?:不是|并非|並非|没有|沒有|不用|非|拒绝|拒絕|未用|未使用|no |not )\s*(?:用|使用|采用|採用|an? )?\s*(?:ai|智能|机器|機器|人工智能|tts)\s*(?:配音|旁白|语音|解说|voice(?:over)?)?/giu, '');
    return filtered.match(positive)?.[0] || '';
  }

  function assess(data, options, style, marketing) {
    const { text, video, clues = '', links = [], marketingText = text, truncated = false, author, displayName, quoteText } = data;
    const flags = [];
    const mark = (key, label) => {
      const mode = options[key];
      if (mode === 'fold' || mode === 'hint') flags.push({key, mode, label});
    };
    const normal = clean(text);
    if (options.marketing && options.marketing !== 'off') {
      const result = marketing || marketingScore(marketingText,links,truncated,openingSignals(marketingText,quoteText),data);
      if (result.score >= options.marketingThreshold) mark('marketing', (result.platformAd ? 'X 广告 ' : '营销程度 ') + result.score + '/100');
    }
    if (options.crypto !== 'off') {
      const account = cryptoAccount(displayName,author);
      if (account) mark('crypto', '币圈账号 · ' + account);
      else {
        const term = cryptoTopic(normal);
        if (term) mark('crypto', '币圈 · ' + term.slice(0, 15));
      }
    }
    if (options.template !== 'off') {
      const {score, pairs, triple, hooks} = style || templateScore(marketingText,openingSignals(marketingText,quoteText),quoteText);
      if (score >= options.threshold) {
        const why = triple ? '连续转折' : pairs ? '对比句 ×' + pairs : '套话 ×' + hooks;
        mark('template', 'AI 文风 ' + score + '/100 · ' + why);
      }
    }
    if (options.copies !== 'off' &&
        /(?:^|[\s【\[（(#。！!，,])(?:本文|全文|原文|文案|内容|內容|本帖|本推|此文)?(?:转[载載]自|轉載自|[转轉]自|[转轉]帖[:：]|搬[运運]自|[摘节節][录錄]自|[转轉][载載][：:]|搬[运運][：:]|copy\s*自|搬[运運](?:分享|侵删|侵刪|自网络|自網絡|$))/mu.test(normal)) {
      mark('copies', '文案含转载标记');
    }
    if (video && options.voice !== 'off') {
      const clue = voiceClue(normal + '\n' + clean(clues));
      if (clue) mark('voice', '疑似 AI 配音 · ' + clue.slice(0, 18));
      else if (options.videoReview) flags.push({key:'video', mode:'hint', label:'视频 · 配音待听辨'});
    }
    return flags;
  }

  // Local comparison only. Hashing is for similarity and minimising stored data,
  // not encryption. Do not upload fingerprints or infer who the original author was.
  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    return (h ^ (h >>> 15)) >>> 0;
  }

  // Distinct from text similarity: match *what* a post talks about or promotes,
  // even after a rewrite. Separate topic candidate extraction from promo folding.
  // Never persist raw terms.
  const trendWindow = 48 * 60 * 60 * 1000;
  function trendSample({text, author, id, links = [], quoteId, quoteAuthor}, signals = [], marketing = null) {
    if (!author || !id) return null;
    const raw = clean(text.slice(0,1200));
    const s = raw.replace(/\s/g,'');
    if (!/\p{Script=Han}/u.test(s) || /不推[荐薦]|不建[议議]|[劝勸]退|[别別]再吹|[别別]被|[骗騙]局|抄[袭襲]|[翻崩]车|[营營][销銷][号號]|[软軟][广廣]|避雷|[求请請]教|求助|[报報][错錯]|打不[开開]/u.test(s)) return null;

    const keys = new Set();
    const strongKeys = new Set();
    const add = (type, value, strong = true) => {
      if (keys.size >= 8) return;
      const h = hash(type + ':' + value);
      keys.add(h);
      if (strong) strongKeys.add(h);
    };
    if (quoteId) add('quote',quoteId,true);
    for (const link of links) {
      const repo = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)/i.exec(link);
      if (repo) add('repo',repo[1].toLowerCase().replace(/\.git$/,''),true);
    }
    if (software.test(s)) {
      // User-supplied topic aliases, scoped to software context. Weak key only:
      // sharing a person alias alone never triggers folding without promo signals.
      if (/土豆姐|@poteto\b/u.test(raw) || quoteAuthor === 'poteto' ||
          (/\blauren\b/u.test(raw) && /skills?|pstack|design-principles|project-goals/u.test(s))) add('source','poteto',false);
      if (/\bpstack\b/u.test(raw)) add('project','pstack',true);
      for (const m of raw.matchAll(/(?:^|[^\w./-])\/([a-z][a-z0-9]{1,30}(?:-[a-z0-9]{2,30}){1,3})\b/gu)) add('command',m[1],true);
      for (const m of raw.matchAll(/(?:[开開]源(?:的|了)?|[项項]目(?:叫|名[为為])?|工具(?:叫|名[为為])?|[试試]用(?:了)?|安[装裝]了?|推[荐薦]|用了|用上)\s*[:「“]?([a-z][\w-]{2,35})\b/gu)) {
        if (!/^(?:github|skills?|agents?|api|the|tool|app|vibe|coding|llms?|cursor|ide|chatgpt|claude)$/.test(m[1])) add('project',m[1],true);
      }
      const title = /(?:^|\n)\s*([\p{Script=Han}]{2,8})\s*(?:——|--|[：:])\s*(?:一[个個款套]|[开開]源)/u.exec(raw);
      if (title && !/项目|工具|教程|推荐|总结|分享|使用方法/u.test(title[1])) add('title',title[1],true);
    }
    if (!keys.size) return null;
    const sigM = signals.reduce((sum,x)=>sum+(x.marketing||0),0);
    const mScore = marketing?.score || 0;
    const rec = recommendation.test(s) && !/不推[荐薦]|并不|並不|避雷|[劝勸]退/u.test(s);
    const promo = (sigM >= 40 || mScore >= 50 || (rec && (links.length > 0 || /[1-9][.、)]|\/[a-z][a-z0-9_-]{3,}/u.test(s)))) ? 2
      : (rec || sigM >= 20 || mScore >= 30) ? 1 : 0;
    if (promo === 0 && !strongKeys.size) return null;
    return {author:hash(author.toLowerCase()),post:hash(String(id)),keys:[...keys],strongKeys:[...strongKeys],promo,rec};
  }

  // Evaluate candidate overlap separately from promotional trigger evidence.
  // Legacy 2.2.0 rows without promo/strongKeys are treated conservatively as promo=1, rec=true.
  function trendEvaluate(history, sample, now) {
    if (!sample?.keys?.length) return {candidateCount:0,promoCount:0,strongPromoCount:0,recPromoCount:0,trigger:false};
    const sampleStrong = new Set(Array.isArray(sample.strongKeys) ? sample.strongKeys : sample.keys);
    const samplePromo = sample.promo === undefined ? 1 : sample.promo;
    const sampleRec = sample.rec === undefined ? (samplePromo >= 1) : !!sample.rec;

    const allAuthors = new Map(sample.keys.map(k=>[k,new Set([sample.author])]));
    const promoAuthors = new Map(sample.keys.map(k=>[k,new Set(samplePromo >= 1 ? [sample.author] : [])]));
    const strongPromoAuthors = new Map([...sampleStrong].map(k=>[k,new Set(samplePromo >= 1 ? [sample.author] : [])]));
    const recPromoAuthors = new Map(sample.keys.map(k=>[k,new Set(samplePromo >= 1 && (sampleRec || samplePromo >= 2) ? [sample.author] : [])]));

    for (const row of history) {
      if (row.post === sample.post || row.at > now || now-row.at >= trendWindow) continue;
      const legacy = row.promo === undefined;
      const rowPromo = legacy ? 1 : row.promo;
      const rowRec = legacy ? true : !!row.rec;
      const rowStrong = Array.isArray(row.strongKeys) ? new Set(row.strongKeys) : null;
      for (const key of row.keys) {
        allAuthors.get(key)?.add(row.author);
        if (samplePromo >= 1 && rowPromo >= 1) {
          promoAuthors.get(key)?.add(row.author);
          if (strongPromoAuthors.has(key) && (!rowStrong || rowStrong.has(key))) {
            strongPromoAuthors.get(key).add(row.author);
          }
          if ((sampleRec || samplePromo >= 2) && (rowRec || rowPromo >= 2)) {
            recPromoAuthors.get(key)?.add(row.author);
          }
        }
      }
    }
    const maxOf = m => Math.max(0,...Array.from(m.values(),s=>s.size));
    const candidateCount = maxOf(allAuthors);
    const promoCount = samplePromo >= 1 ? maxOf(promoAuthors) : 0;
    const strongPromoCount = samplePromo >= 1 ? maxOf(strongPromoAuthors) : 0;
    const recPromoCount = samplePromo >= 1 ? maxOf(recPromoAuthors) : 0;
    const trigger = samplePromo >= 1 && (strongPromoCount >= 2 || (recPromoCount >= 2 && (sampleRec || samplePromo >= 2)));
    return {candidateCount,promoCount,strongPromoCount,recPromoCount,trigger};
  }

  // Count different accounts on one shared promotional topic.
  function trendCount(history, sample, now) {
    return sample && (sample.promo === undefined || sample.promo >= 1)
      ? trendEvaluate(history, sample, now).promoCount : 0;
  }

  function fingerprint(text, handle, id) {
    if (!handle || !id) return null;
    const plain = clean(text.slice(0, 8000))
      .replace(/https?:\/\/\S+|@[a-z0-9_]+/gu, ' ')
      .replace(/[^\p{L}\p{N}]/gu, '');
    if (plain.length < 32) return null;
    const grams = new Set();
    for (let i = 0; i <= plain.length - 5; i++) grams.add(hash(plain.slice(i, i + 5)));
    if (grams.size < 18) return null;
    const sketch = [...grams].sort((a,b) => a-b).slice(0,64);
    return { author: hash(handle.toLowerCase()), post: hash(id), size: plain.length, digest: hash(plain), sketch };
  }

  function similarity(a,b) {
    if (a.post === b.post || a.author === b.author) return 0;
    if (a.digest === b.digest && a.size === b.size) return 100;
    const min = Math.min(a.size, b.size);
    if (min < 52 || min / Math.max(a.size,b.size) < 0.78) return 0;
    // Estimate Jaccard from the lowest 64 distinct shingle hashes in the union.
    let i = 0, j = 0, union = 0, same = 0;
    while (union < 64 && (i < a.sketch.length || j < b.sketch.length)) {
      const x = a.sketch[i] ?? Infinity, y = b.sketch[j] ?? Infinity;
      if (x === y) same++;
      if (x <= y) i++;
      if (y <= x) j++;
      union++;
      if (union - same > 16) return 0;
    }
    return Math.round(100 * same / union);
  }

  const week = 7 * 86400000;
  function remember(history, fp, now) {
    let best = 0;
    for (const old of history) {
      if (now - old.at > week) continue;
      if (old.post === fp.post && old.author === fp.author) return old.match;
      best = Math.max(best, similarity(old, fp));
    }
    const match = best >= 76 ? best : 0;
    history.push({...fp, at: now, match});
    if (history.length > 1200) history.shift();
    return match;
  }

  // Extract abstract, hashed feature keys for opt-in local preference learning.
  // Never store raw text, handles, tickers, or URLs.
  function feedbackFeatures(data, style, marketing) {
    const tags = new Set();
    const norm = label => label.replace(/「[^」]*」/g, '').replace(/[×\d.+]+/g, '').trim();
    for (const item of marketing?.evidence || []) {
      const label = item.label || '';
      if (/^(?:X 页面标注为广告|正文\s|蓝标长文|推广篇幅)/.test(label)) continue;
      const key = norm(label);
      if (key) tags.add('m:' + key);
    }
    for (const item of style?.evidence || []) {
      const key = norm(item.label || '');
      if (key) tags.add('s:' + key);
    }
    if (marketing?.linkCount > 0) tags.add('x:has_external_link');
    if (/\$[a-z]{1,5}(?:\.[a-z])?(?![\w])/i.test(data?.marketingText || '')) tags.add('x:has_cashtag');
    return [...tags].slice(0, 8).map(t => String(hash('fb:' + t)));
  }

  // Bounded local preference delta in [-20, +20], separate from objective scores.
  function feedbackAdjust(features, profile) {
    const weights = profile?.weights;
    if (!weights || !Array.isArray(features) || !features.length) return {delta: 0, matched: 0};
    let total = 0, matched = 0;
    for (const key of features) {
      const w = weights[key];
      if (!w) continue;
      const net = (w.less || 0) - (w.miss || 0);
      total += Math.max(-10, Math.min(10, net * 5));
      matched++;
    }
    return {delta: Math.max(-20, Math.min(20, total)), matched};
  }

  return {defaults, openingSignals, templateScore, marketingScore, textStats, externalLink, cryptoTopic, cryptoAccount, voiceClue, assess, fingerprint, similarity, remember, week, hash, trendSample, trendEvaluate, trendCount, trendWindow, feedbackFeatures, feedbackAdjust};
})();
if (typeof module !== 'undefined') module.exports = Feather;
