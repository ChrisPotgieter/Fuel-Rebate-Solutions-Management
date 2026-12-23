import React, { useEffect, useState } from "react";
import { RotateCcw } from 'lucide-react'; // Optional icon

type CaptchaImageProps = {
  endpoint: string; // e.g. https://<your-region>-<project>.cloudfunctions.net/getCaptcha
  className?: string;
};

const CaptchaImage: React.FC<CaptchaImageProps> = ({ endpoint, className }) => {
  const [captchaUrl, setCaptchaUrl] = useState("");

  // Refreshes the captcha image
  const refreshCaptcha = () => {
    const timestamp = Date.now();
    setCaptchaUrl(`${endpoint}?ts=${timestamp}`); // Bust cache
  };

  // Load on mount
  useEffect(() => {
    refreshCaptcha();
  }, []);

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <img
        src={captchaUrl}
        alt="CAPTCHA"
        className="w-[130px] h-[45px] border rounded bg-gray-100"
      />
      <button
        type="button"
        onClick={refreshCaptcha}
        className="p-1 text-gray-600 hover:text-black"
        title="Refresh CAPTCHA"
      >
        <RotateCcw className="w-4 h-4" />
      </button>
    </div>
  );
};

export default CaptchaImage;
