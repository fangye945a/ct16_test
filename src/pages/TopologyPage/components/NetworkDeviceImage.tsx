/*
 * Copyright (c) 2026 Hunan OpenValley Digital Industry Development Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useState } from 'react';
import { Cpu } from 'lucide-react';
import ct15Image from '@/assets/device-images/CT15.png';
import ct16Image from '@/assets/device-images/CT16.png';
import ct21bImage from '@/assets/device-images/CT21B.png';
import ct23Image from '@/assets/device-images/CT23.png';
import ct31Image from '@/assets/device-images/CT31.png';
import ct32Image from '@/assets/device-images/CT32.png';
import ct33Image from '@/assets/device-images/CT33.png';
import ct34Image from '@/assets/device-images/CT34.png';

const DEVICE_IMAGES: Record<string, string> = {
  CT15: ct15Image,
  CT16: ct16Image,
  CT21B: ct21bImage,
  CT23: ct23Image,
  CT31: ct31Image,
  CT32: ct32Image,
  CT33: ct33Image,
  CT34: ct34Image,
};

interface NetworkDeviceImageProps {
  deviceType: string;
  status: 'online' | 'offline';
  className?: string;
}

export default function NetworkDeviceImage({ deviceType, status, className = '' }: NetworkDeviceImageProps) {
  const [failedSource, setFailedSource] = useState<string>();
  const normalizedType = deviceType.trim().toUpperCase();
  const imageSource = DEVICE_IMAGES[normalizedType];

  return (
    <span className={`flex shrink-0 items-center justify-center ${className}`}>
      {imageSource && imageSource !== failedSource ? (
        <img
          src={imageSource}
          alt={`${normalizedType} 设备图片`}
          className="size-full object-contain"
          draggable={false}
          onError={() => setFailedSource(imageSource)}
        />
      ) : (
        <Cpu
          aria-label={`${normalizedType || '未知类型'}设备图标`}
          className={`size-full p-2 ${status === 'online' ? 'text-[#00B894]' : 'text-[#9CA3AF]'}`}
        />
      )}
    </span>
  );
}
