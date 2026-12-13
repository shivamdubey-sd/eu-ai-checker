import { ButtonLink, Empty } from '@/components/ui';
export default function NotFound() {
  return <Empty title="Page not found" body="The page you asked for does not exist. It may have moved during the redesign." action={<ButtonLink to="/" variant="primary">Go to the home page</ButtonLink>} />;
}
