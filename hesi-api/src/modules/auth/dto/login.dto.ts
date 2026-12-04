import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'liujinyong', description: '登录账号' })
  @IsString()
  username!: string;

  @ApiProperty({ example: '123456', description: '登录密码' })
  @IsString()
  @MinLength(4)
  password!: string;
}

export class SwitchDemoDto {
  @ApiProperty({ example: 'manager', description: '演示账号用户名' })
  @IsString()
  username!: string;
}
