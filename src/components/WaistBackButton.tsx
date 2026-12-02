import React from 'react';

export interface WaistBackButtonProps {
  onBackHome: () => void;
  label?: string;
}

/**
 * 二级页面腰部隐藏式返回主页把手：
 * 贴合屏幕左侧腰部（单手拇指舒适区），平时低透明度隐匿不遮挡内容，触碰即亮起并一键返回主页面。
 */
export const WaistBackButton: React.FC<WaistBackButtonProps> = ({
  onBackHome,
  label = '主页',
}) => {
  return (
    <button
      type="button"
      className="waist-back-trigger"
      onClick={onBackHome}
      aria-label="返回主页面"
      title="返回主页面"
    >
      <span className="waist-back-chevron">‹</span>
      <span className="waist-back-label">{label}</span>
    </button>
  );
};
