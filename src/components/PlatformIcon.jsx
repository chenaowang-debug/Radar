const platformColors = {
  linkedin: "text-[#0a66c2]",
  indeed: "text-[#2164f3]",
  glassdoor: "text-[#0caa41]",
  lever: "text-[#5b21b6]",
  greenhouse: "text-[#15803d]",
};

export default function PlatformIcon({ platform }) {
  return (
    <span className={`text-[9px] font-bold tracking-wide uppercase ${platformColors[platform] || "text-zinc-500"}`}>
      {platform}
    </span>
  );
}
