import React from 'react';
import { CardView } from '../components/Card';
import { WaistBackButton } from '../components/WaistBackButton';
import {
  PENDING_LOCAL_CONFIRMATIONS,
  createCard,
  type FaceCode,
  type HengyangRuleConfig,
} from '../rules/hengyang';

export interface RulesPageProps {
  config: HengyangRuleConfig;
  onBack: () => void;
  onBackHome: () => void;
  onOpenSettings: () => void;
}

function miniDemo(faces: FaceCode[], faceDownCount = 0) {
  return (
    <div style={{ display: 'flex', gap: 5, marginTop: 8 }}>
      {faces.map((f, idx) => (
        <CardView
          key={`${f}-${idx}`}
          card={createCard(f, (idx % 4) as 0 | 1 | 2 | 3)}
          size="xs"
          faceDown={idx < faceDownCount}
        />
      ))}
    </div>
  );
}

const RULE_SECTIONS: {
  id: number;
  title: string;
  body: string;
  pending?: boolean;
  demo?: FaceCode[];
  faceDown?: number;
}[] = [
  { id: 1, title: '1. 游戏介绍', body: '衡阳十胡卡是湖南衡阳地区极具代表性的传统字牌跑胡子玩法。本版本专为三人制单机设计，10胡起胡，讲究胡息、囤数、名堂与醒牌配合。' },
  { id: 2, title: '2. 牌库组成', body: '共 80 张牌：小字一至十各 4 张（40张），大字壹至拾各 4 张（40张）。其中小二/小七/小十、大贰/大柒/大拾共 24 张为红字，其余 56 张为黑字。', demo: ['S2', 'S7', 'S10', 'B2', 'B7', 'B10'] },
  { id: 3, title: '3. 三人发牌', body: '固定三人（你 + 稳健AI + 进攻AI）：庄家 21 张（第 21 张单独作为庄家示众牌公开展示），两名闲家各 20 张，牌墩剩余 19 张，合计 80 张。' },
  { id: 4, title: '4. 庄家与闲家', body: '庄家起手先检查天胡，若未天胡则先打出一张牌开启回合；三人按固定顺序轮流摸牌与响应，局终自动轮庄（默认赢家坐庄，流局下家坐庄，可配置）。' },
  { id: 5, title: '5. 碰牌', body: '手中有两张相同牌，他人打出或摸牌示众第三张相同牌时可碰牌，三张全亮。大字碰 3 胡，小字碰 1 胡。', demo: ['B4', 'B4', 'B4'] },
  { id: 6, title: '6. 坎牌', body: '起手即拥有三张相同牌称为坎，系统自动锁定为独立牌组，不可随意拆开。大字坎 6 胡，小字坎 3 胡。', demo: ['S6', 'S6', 'S6'] },
  { id: 7, title: '7. 笑牌（偎）', body: '手中有两张相同牌，自己从牌墩摸到第三张相同牌形成笑：盖住原有两张，亮出新摸张。大字笑 6 胡，小字笑 3 胡。', demo: ['B5', 'B5', 'B5'], faceDown: 2 },
  { id: 8, title: '8. 跑牌', body: '从牌墩摸到第四张相同牌与已碰出（或坎）牌组结合为跑（严禁用他人手中打出的牌直接跑碰）。大字跑 9 胡，小字跑 6 胡。第 2 次及以上跑/倾执行重跑不打牌。', demo: ['S3', 'S3', 'S3', 'S3'] },
  { id: 9, title: '9. 倾牌（提）', body: '自己摸到第四张相同牌将原来的笑转为倾（或起手四张相同）：盖三张，亮一张。大字倾 12 胡，小字倾 9 胡。', demo: ['B8', 'B8', 'B8', 'B8'], faceDown: 3 },
  { id: 10, title: '10. 恰牌', body: '上家打出或摸牌示众无人碰/跑/倾/笑时，可与手中牌组成顺子、二七十或大小三搭。若启用比牌（下火），手中剩余同面牌须一并成组亮出。', pending: true, demo: ['S2', 'S3', 'S4'] },
  { id: 11, title: '11. 顺子', body: '同大小三张连续数字为一句话（如小四、小五、小六），不可大小字混搭。其中一二三（3胡）、壹贰叁（6胡）带胡息，其余顺子 0 胡。', demo: ['B1', 'B2', 'B3'] },
  { id: 12, title: '12. 大小三搭', body: '同点数的两张大字加一张小字，或两张小字加一张大字，属于合法搭子（0 胡）。', demo: ['S9', 'S9', 'B9'] },
  { id: 13, title: '13. 二七十', body: '同大小的小二/小七/小十（3胡）或大贰/大柒/大拾（6胡）为特殊红字组合，不按连续数字处理。', demo: ['B2', 'B7', 'B10'] },
  { id: 14, title: '14. 胡息计算', body: '胡息由碰、坎、笑、跑、倾及一二三/二七十合计而成，全由统一规则引擎计算，达到起胡门槛（默认 10 胡）且满足完整牌型结构方可胡牌。' },
  { id: 15, title: '15. 起胡和囤数', body: '默认 10 胡起胡。基础囤数按独立查表配置：10胡=3囤、11胡=1囤、12~14胡=2囤、15胡=3囤，15胡后每增 3 胡增 1 囤。', pending: true },
  { id: 16, title: '16. 点胡', body: '胡牌时整副牌有且仅有 1 张红字，默认 3 番。' },
  { id: 17, title: '17. 红胡', body: '胡牌时红字达到 10 张翻 2 倍；达到 13 张及以上（大红胡）翻 5 倍。红字按玩家完整胡牌手牌+牌组统计。' },
  { id: 18, title: '18. 黑胡', body: '胡牌时整副牌没有任何红字（0张红字），默认 5 番。' },
  { id: 19, title: '19. 自摸', body: '自己从牌墩摸到最终胡牌张，默认翻 2 倍，其余两家各付一份。' },
  { id: 20, title: '20. 放炮', body: '他人打出的牌被胡，按衡阳十胡卡规则点炮者承担两家分数（出两个人的钱），另一闲家不扣分。多人同时胡默认按逆时针最近家优先（可配置）。', pending: true },
  { id: 21, title: '21. 天胡', body: '庄家起手 21 张无需出牌即可直接胡牌，默认 5 番。' },
  { id: 22, title: '22. 地胡', body: '庄家打出的第一张牌，闲家直接胡牌，默认 5 番。' },
  { id: 23, title: '23. 地到底', body: '闲家未改变手牌结构（含起手倾直胡等情形）直接胡牌，独立于普通地胡，默认 5 番。' },
  { id: 24, title: '24. 翻醒', body: '胡牌后翻开牌墩第一张牌确定醒牌（如翻出大壹醒大贰），手牌及牌组每中一张醒牌加 1 囤。海底胡因无墩牌采用独立海底醒牌规则。', pending: true },
  { id: 25, title: '25. 随醒', body: '在随醒配置或海底兜底模式下，胡牌最终张即为醒牌，按中张数增加囤数。', pending: true },
  { id: 26, title: '26. 臭牌和过张子', body: '臭牌：跳过可碰/可恰的牌面后，本局内不可再碰/恰同面牌；过张子：自己打出或跳过胡的牌面不可再接他人放炮胡（均可在规则配置中心开关）。' },
];

export const RulesPage: React.FC<RulesPageProps> = ({
  config,
  onBack,
  onBackHome,
  onOpenSettings,
}) => {
  return (
    <div className="page-container">
      <WaistBackButton onBackHome={onBackHome} />
      <header className="page-header">
        <button type="button" className="pill-btn" onClick={onBack}>
          返回
        </button>
        <h1 className="page-title">衡阳十胡卡规则中心</h1>
        <button type="button" className="pill-btn" onClick={onOpenSettings}>
          配置
        </button>
      </header>

      <div className="panel-card" style={{ fontSize: 12 }}>
        <div style={{ color: 'var(--gold-soft)', fontWeight: 600 }}>
          当前规则版本：{config.variantName} ({config.version})
        </div>
        <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
          以下标注「本地规则待确认」的条目均已隔离在规则配置中心，可按当地牌桌习惯一键调整，无需改动引擎代码。
        </div>
      </div>

      {/* 胡息速查表 */}
      <div className="panel-card">
        <strong style={{ color: 'var(--gold-soft)', fontSize: 14 }}>基础胡息表</strong>
        <table className="rule-table">
          <thead>
            <tr>
              <th>牌型</th>
              <th>大字胡息</th>
              <th>小字胡息</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>碰</td><td>{config.huXi.pengBig}</td><td>{config.huXi.pengSmall}</td></tr>
            <tr><td>坎</td><td>{config.huXi.kanBig}</td><td>{config.huXi.kanSmall}</td></tr>
            <tr><td>笑</td><td>{config.huXi.xiaoBig}</td><td>{config.huXi.xiaoSmall}</td></tr>
            <tr><td>跑</td><td>{config.huXi.paoBig}</td><td>{config.huXi.paoSmall}</td></tr>
            <tr><td>倾</td><td>{config.huXi.qingBig}</td><td>{config.huXi.qingSmall}</td></tr>
            <tr><td>壹贰叁 / 一二三</td><td>{config.huXi.big123}</td><td>{config.huXi.small123}</td></tr>
            <tr><td>贰柒拾 / 二七十</td><td>{config.huXi.big2710}</td><td>{config.huXi.small2710}</td></tr>
          </tbody>
        </table>
      </div>

      {/* 待确认规则汇总 */}
      <div className="panel-card">
        <strong style={{ color: 'var(--gold-soft)', fontSize: 14 }}>
          待本地实战确认配置项
        </strong>
        {PENDING_LOCAL_CONFIRMATIONS.map((item) => (
          <div
            key={item.key}
            style={{
              marginTop: 8,
              paddingTop: 8,
              borderTop: '1px solid rgba(212,170,90,0.16)',
              fontSize: 12,
            }}
          >
            <div style={{ color: 'var(--gold-soft)' }}>
              {item.title}
              <span className="tag-pending">本地规则待确认</span>
            </div>
            <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
              默认：{item.currentDefault}
            </div>
          </div>
        ))}
      </div>

      {/* 26 板块完整说明 */}
      {RULE_SECTIONS.map((sec) => (
        <div key={sec.id} className="panel-card">
          <div style={{ fontWeight: 600, color: 'var(--gold-soft)', fontSize: 14 }}>
            {sec.title}
            {sec.pending && <span className="tag-pending">本地规则待确认</span>}
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.55, color: 'var(--text-light)' }}>
            {sec.body}
          </p>
          {sec.demo && miniDemo(sec.demo, sec.faceDown ?? 0)}
        </div>
      ))}
    </div>
  );
};
